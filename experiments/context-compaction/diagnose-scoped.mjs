import fs from 'node:fs';
import path from 'node:path';
import { ScopedEvidenceProjector } from './scope-projector.mjs';
import { EvidenceProjector } from './evidence-projector.mjs';
const dir = path.resolve(process.argv[2]);
const data = JSON.parse(fs.readFileSync(path.join(dir,'cases.json'),'utf8'));
const results = JSON.parse(fs.readFileSync(path.join(dir,'results.json'),'utf8'));
const item = data.cases.find(item => item.id === 'proposal-and-acceptance');
const evidence = [];
for (const [label, Type] of [['V2',EvidenceProjector],['B',ScopedEvidenceProjector]]) {
  const p = new Type({ taskText:item.text,windowTokens:24000,outputReserve:2048,scope:item.id,
    contracts:{read_group_snapshot:{effect:'read',omitFields:['body']}} });
  const original = {role:'tool',tool_call_id:'snapshot-doc-0',content:JSON.stringify(item.documents[0])};
  const projected = JSON.parse(p.shrink(original,{tool:'read_group_snapshot',round:0}));
  const selected = projected.body.evidence?.excerpts || [];
  evidence.push({arm:label,excerptCount:selected.length,selectedLines:selected.map(row=>row.line),
    relevantRecords:selected.filter(row=>item.expected.evidence.some(e=>e.line===row.line)),
    missingRelevant:item.expected.evidence.filter(e=>!selected.some(row=>row.line===e.line))});
}
const failures = results.rows.filter(row=>row.caseId===item.id).map(row=>({arm:row.variant,repeat:row.repeat,error:row.error,text:row.text,
  requests:row.requests.map(r=>({round:r.round,chars:r.messageChars,estimate:r.compression.afterEstimate,toolCalls:r.toolCalls})),
  lookups:row.lookups.map(l=>({args:l.arguments,result:l.result}))}));
fs.writeFileSync(path.join(dir,'failure-diagnosis.json'),JSON.stringify({caseId:item.id,evidence,failures},null,2)+'\n');
console.log(JSON.stringify({evidence,failures:failures.map(({lookups,...row})=>({...row,lookups:lookups.map(l=>({args:l.args,matched:l.result?.matched,coverage:l.result?.coverage,lines:l.result?.excerpts?.map(e=>e.line)}))}))},null,2));
