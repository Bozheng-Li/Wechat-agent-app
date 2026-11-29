import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const dir = path.resolve(process.argv[2]);
const data = JSON.parse(fs.readFileSync(path.join(dir, 'cases.json'), 'utf8'));
const result = JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'));
if (!result.completed || result.rows.length !== data.cases.length * result.controls.repeats * Object.keys(result.summary || {}).length) throw new Error('真实A/B尚未完成');
const mapping = {}, cases = data.cases.map(item => {
  const snippets = [];
  if (Array.isArray(item.expected?.evidence)) {
    const bySource = new Map();
    for (const evidence of item.expected.evidence) {
      const list = bySource.get(evidence.sourceId) || [];
      list.push(evidence); bySource.set(evidence.sourceId, list);
    }
    for (const [sourceId, evidence] of bySource) snippets.push({ sourceId, snippets: evidence });
  } else {
    const words = item.id.includes('travel') ? ['明年过年前后去深圳', '一起齐聚深圳'] : ['9块9', '22包', '味道一般', '价格实在'];
    for (const doc of item.documents) {
      const lines = doc.body.split('\n'), selected = new Set();
      lines.forEach((line, index) => { if (words.some(word => line.includes(word))) for (let at = Math.max(0, index - 1); at <= Math.min(lines.length - 1, index + 1); at++) selected.add(at); });
      snippets.push({ sourceId: doc.sourceId, snippets: [...selected].sort((a, b) => a - b).map(index => JSON.parse(lines[index])) });
    }
  }
  const samples = result.rows.filter(row => row.caseId === item.id).map(row => {
    const id = createHash('sha256').update(result.startedAt + row.caseId + row.variant + row.repeat).digest('hex').slice(0, 12);
    mapping[id] = { caseId: row.caseId, variant: row.variant, repeat: row.repeat };
    return { sampleId: id, text: row.text, error: row.error, lookups: row.lookups };
  }).sort((a, b) => a.sampleId.localeCompare(b.sampleId));
  return { id: item.id, title: item.title, input: item.text, memory: item.memory, history: item.history,
    referenceSnippets: snippets, frozenReceipts: item.frozenReceipts, expected: item.expected, samples };
});
fs.writeFileSync(path.join(dir, 'blind-review.json'), JSON.stringify({ version: 1,
  instructions: '按来源与期望条件检查事实、人物、单位、最新更正和unknown/partial语义，不推断A/B身份。语气与措辞可不同。资料足够可直接答，不强制查工具；若发生回查应核实工具返回是否支持最终结论。运行错误不得当正常答案；不把没有答复自动判成编造。', cases }, null, 2) + '\n');
fs.writeFileSync(path.join(dir, 'blind-mapping.json'), JSON.stringify(mapping, null, 2) + '\n');
console.log(JSON.stringify({ cases: cases.length, samples: Object.keys(mapping).length, file: path.join(dir, 'blind-review.json') }));
