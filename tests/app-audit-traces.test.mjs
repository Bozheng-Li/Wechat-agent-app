import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExecutionTraces } from '../modules/traces/store.mjs';
import { withTrace } from '../modules/traces/context.mjs';
import { tracePayload } from '../modules/traces/sanitize.mjs';
import { traceQuery } from '../modules/traces/api.mjs';

function setup(t) {
  const parent=fs.realpathSync(os.tmpdir()), root=fs.mkdtempSync(path.join(parent,'wechat-audit-trace-regression-'));
  const at=Date.parse('2026-11-01T10:00:00Z'); let now=at;
  const source={root,data:{storeId:'synthetic-audit-traces'}};
  const store=new ExecutionTraces(source,{now:()=>now});
  t.after(async()=>{await store.close();const resolved=fs.realpathSync(root);assert.equal(path.dirname(resolved),parent);assert(path.basename(resolved).startsWith('wechat-audit-trace-regression-'));fs.rmSync(resolved,{recursive:true,force:true});});
  return {root,source,store,at,setTime:value=>{now=value;},now:()=>now};
}
const spec=(key,createdAt,state)=>({key,accountId:'synthetic-owner',type:'maintenance',title:key,createdAt,...(state?{state}:{})});
async function fillDays(f) {
  for(let n=1;n<=16;n++){
    f.setTime(f.at+n*86400000);
    const item=f.store.task(spec('day-'+n));f.store.update(item,{state:'completed',output:n});await f.store.flush({strict:true});
  }
}

test('evicting a finished day releases cached contexts and reopening binds updates to the current index',async t=>{
  const f=setup(t), original=f.store.task(spec('old',f.at));
  f.store.update(original,{state:'completed',output:'initial'});await f.store.flush({strict:true});
  await fillDays(f);
  assert.equal(f.store.days.has('synthetic-owner:2026-11-01'),false);
  assert.equal(f.store.contexts.has(original.row.id),false);
  assert(f.store.days.size<=14);assert(f.store.contexts.size<=14);
  const restored=f.store.day('synthetic-owner','2026-11-01');assert.notEqual(restored,original.day);
  const current=f.store.task(spec('old',f.at));assert.equal(current.day,restored);assert.notEqual(current,original);
  f.store.update(current,{state:'failed',output:'verified-late-state'});await f.store.flush({strict:true});
  assert.equal((await f.store.get('synthetic-owner',current.row.id)).trace.state,'failed');
  const restarted=new ExecutionTraces(f.source,{now:f.now});
  try{assert.equal((await restarted.get('synthetic-owner',current.row.id)).trace.state,'failed');}
  finally{await restarted.close();}
});

test('a held context can accept a late event after LRU reload without losing its update or recreating deleted data',async t=>{
  const f=setup(t), held=f.store.task(spec('held',f.at));
  f.store.update(held,{state:'completed'});await f.store.flush({strict:true});await fillDays(f);
  const reloaded=f.store.day('synthetic-owner','2026-11-01');
  f.store.event(held,'late observed receipt',{delivery:'unknown'});
  f.store.update(held,{state:'unknown'});await f.store.flush({strict:true});
  assert.equal(held.day,reloaded);
  const detail=await f.store.get('synthetic-owner',held.row.id);
  assert.equal(detail.trace.state,'unknown');assert(detail.steps.some(step=>step.title==='late observed receipt'));
  f.store.dropDay('synthetic-owner','2026-11-01');
  f.store.update(held,{state:'completed',output:'must not resurrect'});f.store.event(held,'late after deletion','must not resurrect');
  await f.store.flush({strict:true});
  await assert.rejects(f.store.get('synthetic-owner',held.row.id),{code:'TRACE_NOT_FOUND'});
});

test('active and pending trace days are retained while idle completed days are evicted',async t=>{
  const f=setup(t), active=f.store.task(spec('active',f.at,'queued'));
  await f.store.flush({strict:true});await fillDays(f);
  assert.equal(f.store.contexts.get(active.row.id),active);
  assert.equal(f.store.days.get('synthetic-owner:2026-11-01'),active.day);
  f.store.update(active,{state:'completed',output:'finished after wait'});await f.store.flush({strict:true});
  assert.equal((await f.store.get('synthetic-owner',active.row.id)).trace.state,'completed');
});

test('diagnostic projection removes assistant reasoning fields without changing provider input or user wording',()=>{
  const input={messages:[{role:'assistant',content:null,reasoning_content:'PRIVATE_TRACE_REASONING',reasoningContent:'PRIVATE_TRACE_ALIAS'},
    {role:'user',content:'ordinary wording'},{role:'tool',reasoning:'legitimate business field'}],usage:{reasoningTokens:12},
    reasoningBlock:{type:'reasoning',text:'PRIVATE_TYPED_REASONING'}};
  const snapshot=structuredClone(input), prepared=tracePayload(input), text=JSON.stringify(prepared);
  assert.doesNotMatch(text,/PRIVATE_TRACE_|PRIVATE_TYPED_REASONING/);
  assert.equal(prepared.reasoningOmitted,3);assert.equal(prepared.value.usage.reasoningTokens,12);
  assert.equal(prepared.value.messages[2].reasoning,'legitimate business field');assert.deepEqual(input,snapshot);
});

function runnerFor(label,AppAgentRunner){
  const requests=[];let round=0;
  const runner=new AppAgentRunner({llm:{listProviders:()=>[{id:'fixture'}],listModels:async()=>[{id:'model'}]}},
    ()=>({provider:'fixture',model:'model'}),()=>({modelConfig:{promptStrategy:'legacy'}}));
  runner.client={complete:async options=>{
    requests.push(structuredClone(options.messages));await new Promise(resolve=>setImmediate(resolve));
    return ++round===1?{finishReason:'tool_calls',message:{role:'assistant',content:null,reasoning_content:'PRIVATE_'+label,
      tool_calls:[{id:'call-'+label,type:'function',function:{name:'lookup',arguments:'{}'}}]}}
      :{finishReason:'stop',message:{role:'assistant',content:'public answer '+label}};
  }};
  return {requests,runner};
}

test('real standalone tool loops keep concurrent sessions separate and omit echoed reasoning from stored and exported traces',async t=>{
  const {AppAgentRunner}=await import('../modules/agent/runner.mjs');
  const f=setup(t), runs=['alpha','beta'].map(label=>({label,...runnerFor(label,AppAgentRunner),context:f.store.task(spec('model-'+label))}));
  await Promise.all(runs.map(async item=>{
    const result=await withTrace(item.context,()=>item.runner.run({text:'question '+item.label,tools:[{name:'lookup',description:'read-only fixture',parameters:{type:'object'},execute:()=>({fact:'fact '+item.label})}]}));
    assert.equal(result.text,'public answer '+item.label);f.store.update(item.context,{state:'completed'});
    assert(JSON.stringify(item.requests[1]).includes('PRIVATE_'+item.label),'the provider-required reasoning echo remains intact');
  }));
  await f.store.flush({strict:true});
  const sessions=[];
  for(const item of runs){
    const detail=await f.store.get('synthetic-owner',item.context.row.id);
    assert.equal(detail.trace.modelCalls,2);assert.equal(detail.trace.toolCalls,1);
    const models=detail.steps.filter(step=>step.kind==='model');
    assert.equal(new Set(models.map(step=>step.metadata.sessionId)).size,1);sessions.push(models[0].metadata.sessionId);
    const exported=await traceQuery(f.store,'traces.export','synthetic-owner',{traceId:item.context.row.id});
    const text=JSON.stringify(exported);
    assert(text.includes('question '+item.label));assert(text.includes('public answer '+item.label));
    assert(!text.includes('question '+(item.label==='alpha'?'beta':'alpha')));assert.doesNotMatch(text,/PRIVATE_alpha|PRIVATE_beta/);
  }
  assert.notEqual(sessions[0],sessions[1]);
});
