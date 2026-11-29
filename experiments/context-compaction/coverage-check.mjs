import fs from 'node:fs';
import path from 'node:path';
import { ScopedEvidenceProjector } from './scope-projector.mjs';
const dir = path.resolve(process.argv[2]);
const data = JSON.parse(fs.readFileSync(path.join(dir, 'cases.json'), 'utf8'));
const out = [];
for (const item of data.cases) {
  const p = new ScopedEvidenceProjector({ taskText: item.text, windowTokens: 24000, outputReserve: 2048, scope: item.id,
    contracts: { read_group_snapshot: { effect: 'read', omitFields: ['body'] } } });
  const original = { role: 'tool', tool_call_id: 'snapshot-doc-0', content: JSON.stringify(item.documents[0]) };
  const projected = JSON.parse(p.shrink(original, { tool: 'read_group_snapshot', round: 0 }));
  const selected = projected.body.evidence?.excerpts || [];
  const expected = item.expected.evidence || [];
  out.push({ caseId: item.id, selected: selected.length, evidenceTotal: expected.length,
    covered: expected.filter(e => selected.some(row => row.line === e.line)).length,
    missing: expected.filter(e => !selected.some(row => row.line === e.line))
      .map(e => `${e.line}:${e.speaker}:${e.quote.slice(0, 30)}`) });
}
console.log(JSON.stringify(out, null, 2));
