import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork, spawnSync } from 'node:child_process';
import { rolldown } from 'rolldown';

const root = path.resolve(import.meta.dirname, '..');
const bundledPython = path.join(root, 'runtime/python/python.exe');
const python = fs.existsSync(bundledPython) ? bundledPython : process.platform === 'win32' ? 'python' : 'python3';

test('Python protobuf/frame parsing rejects invalid boundaries while legal captures remain compatible', () => {
  const result = spawnSync(python, ['-B', path.join(root, 'tests/fixtures/audit-protocol.py')],
    { cwd: root, windowsHide: true, timeout: 30000, encoding: 'utf8' });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /Ran 9 tests/);
});

const mocks = {
  './protocol/backend.ts': `export class ProtocolBackend {
    constructor() { this.session = { value: { wxid: 'audit-owner' } }; this.sent = 0; }
    subscribe() {} status() { return { online: true, diagnostics: { account: { id: 'audit-owner' }, sent: this.sent } }; }
    async sendMessage(params) {
      this.sent++;
      const count = Math.ceil(Buffer.byteLength(params.message[0].data.text) / 1800);
      const parts = Array.from({length: count}, (_, index) => ({index, type:'text', state:'acknowledged',
        serverMessageId:String(9007199254741000n + BigInt(index)), text:params.message[0].data.text.slice(index*1800,(index+1)*1800),
        time:1795238600+index, observedAt:1795238600000+index, raw:'PRIVATE_ACK_BODY', credential:'PRIVATE_TOKEN'}));
      parts.push({index:parts.length,type:'text',state:'unknown',text:'remaining bubble',raw:'PRIVATE_UNKNOWN_BODY'});
      if (params.peerId === 'invalid@chatroom') parts[1].index = -1;
      throw Object.assign(new Error('PRIVATE_TRANSPORT_ERROR'), {code:'ERR_SEND_FAILED', details:{delivery:'partially-acknowledged',
        acknowledgedMessageIds:parts.filter(part => part.state === 'acknowledged').map(part => part.serverMessageId),
        deliveryParts:parts,rawPacket:'PRIVATE_PACKET'}});
    }
    async close() {}
  }`,
  './protocol/login.ts': `export class QrLoginManager { status() { return {state:'idle'}; } async close() {} }`,
  './paths.ts': `export const protectStorage=()=>{}; export const projectPaths=root=>({private:root,cache:root});`,
  './protocol/media-loader.mjs': `export const loadObservedMedia=()=>{throw Error('offline fixture');};`,
};
const workerBuild = await rolldown({ input: path.join(root, 'backend/worker.mjs'), platform: 'node', plugins: [{name:'audit-offline-worker',
  resolveId(source) { return Object.hasOwn(mocks, source) ? '\0audit:' + source : null; },
  load(id) { return id.startsWith('\0audit:') ? mocks[id.slice('\0audit:'.length)] : null; },
}] });
let workerCode;
try { const {output} = await workerBuild.generate({format:'cjs'}); assert.equal(output.length,1); workerCode=output[0].code; }
finally { await workerBuild.close(); }
function temporary(t, prefix) {
  const parent=fs.realpathSync(os.tmpdir()), directory=fs.mkdtempSync(path.join(parent,prefix));
  t.after(()=>{ const resolved=fs.realpathSync(directory);assert.equal(path.dirname(resolved),parent);assert(path.basename(resolved).startsWith(prefix));fs.rmSync(resolved,{recursive:true,force:true}); });
  return directory;
}
async function isolatedWorker(t) {
  const directory=temporary(t,'wechat-audit-worker-'), entry=path.join(directory,'worker.cjs');
  fs.writeFileSync(entry,workerCode);
  const child=fork(entry,[directory],{execArgv:[],windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],env:{...process.env,NAPCAT_RESOURCE_ROOT:directory}});
  const ready=Promise.withResolvers(), exited=Promise.withResolvers(), pending=new Map();let serial=0;
  child.on('message',message=>{
    if(message.type==='ready')ready.resolve();
    if(message.type==='result'){const value=pending.get(message.id);if(value){pending.delete(message.id);clearTimeout(value.timer);value.resolve(message);}}
  });
  child.on('error',error=>ready.reject(error));
  child.on('exit',()=>{ready.reject(Error('Offline worker exited'));for(const value of pending.values()){clearTimeout(value.timer);value.reject(Error('Offline worker exited'));}pending.clear();exited.resolve();});
  const call=(op,args)=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('Offline worker timed out'));},5000);pending.set(id,{resolve,reject,timer});child.send({type:'call',id,op,args});});
  t.after(async()=>{if(child.connected){try{await call('close');}catch{child.kill();}}else if(child.exitCode===null&&child.signalCode===null)child.kill();await exited.promise;});
  await ready.promise;return{call};
}

test('worker preserves more than 256 valid text ACKs and an unknown tail without forwarding private fields or retrying', async t => {
  const worker=await isolatedWorker(t), text='A'.repeat(257*1800);
  const result=await worker.call('send',{accountId:'audit-owner',chatType:'group',peerId:'synthetic@chatroom',message:[{type:'text',data:{text}}]});
  assert.equal(result.ok,false);assert.equal(result.error.details.delivery,'partially-acknowledged');
  const parts=result.error.details.deliveryParts;
  assert.equal(parts?.length,258);
  for(let index=0;index<257;index++) assert.deepEqual(parts[index],{index,type:'text',state:'acknowledged',
    serverMessageId:String(9007199254741000n+BigInt(index)),text:'A'.repeat(1800),time:1795238600+index,observedAt:1795238600000+index});
  assert.deepEqual(parts.at(-1),{index:257,type:'text',state:'unknown',text:'remaining bubble'});
  assert.equal(parts.filter(part=>part.state==='acknowledged').map(part=>part.text).join(''),text);
  assert(!JSON.stringify(result).includes('PRIVATE_'));
  assert.equal((await worker.call('status')).value.sent,1);
});

test('worker continues rejecting a malformed receipt table regardless of its size', async t => {
  const worker=await isolatedWorker(t);
  const result=await worker.call('send',{accountId:'audit-owner',chatType:'group',peerId:'invalid@chatroom',message:[{type:'text',data:{text:'A'.repeat(257*1800)}}]});
  assert.equal(result.ok,false);assert.equal(result.error.details.deliveryParts,undefined);
  assert.equal(result.error.details.delivery,'partially-acknowledged');assert(!JSON.stringify(result).includes('PRIVATE_'));
});

// Simulate Windows and substitute only its OS commands; ACLs on the host are never touched.
const aclMock = `export const calls=[];let denied=false;export const setDenied=value=>{denied=value;calls.length=0;};
  export function execFileSync(file,args){calls.push({file,args});if(file.endsWith('whoami.exe'))return '"synthetic","S-1-5-21-123-456-789-1001"';
  if(denied)throw Error('isolated ACL command failed');return '';}`;
const pathsBuild=await rolldown({input:'virtual:audit-paths',platform:'node',
  resolve:{alias:{'@napcat-wechat/protocol':path.join(root,'backend/wechat/types.ts')}},
  plugins:[{name:'audit-acl-command',resolveId(source){if(source==='virtual:audit-paths')return source;if(source==='node:child_process'||source==='audit-exec')return'\0audit-exec';return null;},
    load(id){if(id==='\0audit-exec')return aclMock;if(id==='virtual:audit-paths')return `export * from ${JSON.stringify(path.join(root,'backend/wechat/paths.ts'))};export {calls,setDenied} from 'audit-exec';`;return null;},
    transform(code,id){if(id===path.join(root,'backend/wechat/paths.ts'))return code.replace('if (process.platform !== "win32") return;','');return null;}}]});
let paths;
try{const{output}=await pathsBuild.generate({format:'esm'});assert.equal(output.length,1);paths=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));}
finally{await pathsBuild.close();}

test('a corrupt or invalid ACL marker triggers protection again, then publishes a reusable complete marker', t=>{
  const directory=temporary(t,'wechat-audit-acl-'),p=paths.projectPaths(directory),marker=path.join(p.state,'private-acl-v1.json');
  for(const broken of ['','{','null','{"protectedPaths":[]}','{"protectedPaths":["storage",42]}']){
    paths.setDenied(false);fs.writeFileSync(marker,broken);paths.protectStorage(directory);
    assert(paths.calls.some(call=>call.file.endsWith('icacls.exe')));
    const saved=JSON.parse(fs.readFileSync(marker,'utf8'));assert.deepEqual(saved.protectedPaths,['storage']);assert(Number.isSafeInteger(saved.at));
    assert(!fs.readdirSync(p.state).some(name=>name.endsWith('.tmp')));
    paths.setDenied(false);paths.protectStorage(directory);assert.equal(paths.calls.length,0);
  }
});

test('failed ACL protection leaves a corrupt marker recoverable and cannot claim protection succeeded',t=>{
  const directory=temporary(t,'wechat-audit-acl-fail-'),p=paths.projectPaths(directory),marker=path.join(p.state,'private-acl-v1.json');
  fs.writeFileSync(marker,'{');paths.setDenied(true);
  assert.throws(()=>paths.protectStorage(directory),/isolated ACL command failed/);
  assert.equal(fs.readFileSync(marker,'utf8'),'{');assert(paths.calls.some(call=>call.file.endsWith('icacls.exe')));
  paths.setDenied(false);paths.protectStorage(directory);assert.deepEqual(JSON.parse(fs.readFileSync(marker,'utf8')).protectedPaths,['storage']);
});
