import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const root = path.resolve(import.meta.dirname, '../..');
const dirs = process.argv.slice(2).map(value => path.resolve(value));
if (!dirs.length) throw new Error('需要一个或多个真实评测目录');
const hash = value => createHash('sha256').update(value).digest('hex');
const sumUsage = rows => rows.flatMap(row => row.requests).reduce((total, request) => {
  const u = request.usage; if (!u) return total;
  total.input += u.input_tokens ?? u.prompt_tokens ?? 0; total.output += u.output_tokens ?? u.completion_tokens ?? 0;
  total.cached += u.input_tokens_details?.cached_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0; return total;
}, { input: 0, output: 0, cached: 0 });
const median = list => { const a = [...list].sort((a, b) => a - b); return a.length ? (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2 : null; };
const runs = dirs.map(dir => {
  const report = JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'));
  const casesBytes = fs.readFileSync(path.join(dir, 'cases.json'));
  if (!report.completed) throw new Error('评测尚未完成：' + dir);
  if (hash(casesBytes) !== report.fingerprints.cases) throw new Error('输入场景发生变化');
  const data = JSON.parse(casesBytes), reviewFile = path.join(dir, 'review.json');
  const grades = fs.existsSync(reviewFile) ? JSON.parse(fs.readFileSync(reviewFile, 'utf8')).samples : [];
  const mapFile = path.join(dir, 'blind-mapping.json');
  const mapping = fs.existsSync(mapFile) ? JSON.parse(fs.readFileSync(mapFile, 'utf8')) : {};
  const getGrade = row => { const entry = Object.entries(mapping).find(([, m]) => m.caseId === row.caseId && m.variant === row.variant && m.repeat === row.repeat); return entry && grades.find(g => g.sampleId === entry[0]); };
  if (grades.length && grades.length !== report.rows.length) throw new Error('独立评分不完整');
  const variants = Object.keys(report.summary || {});
  if (!variants.includes('A') || !variants.includes('B')) throw new Error('缺少当前A/B实验组');
  const initialPairs = data.cases.flatMap(item => Array.from({ length: report.controls.repeats }, (_, i) => {
    const pair = variants.map(variant => report.rows.find(row => row.caseId === item.id && row.repeat === i + 1 && row.variant === variant)).filter(Boolean);
    return { id: item.id, repeat: i + 1, sameInput: pair.length === variants.length && pair.every(row => row.baseInputSha256 === pair[0].baseInputSha256),
      sameSchema: pair.length === variants.length && pair.every(row => row.toolSchemaSha256 === pair[0].toolSchemaSha256),
      sameMemory: pair.length === variants.length && pair.every(row => row.memorySha256 === pair[0].memorySha256) };
  }));
  if (!initialPairs.every(pair => pair.sameInput && pair.sameSchema && pair.sameMemory)) throw new Error('A/B初始条件不一致');
  const summary = {};
  for (const group of ['all', 'long', 'short']) summary[group] = Object.fromEntries(variants.map(variant => {
    const selected = report.rows.filter(row => row.variant === variant && (group === 'all' || (row.caseId === 'short-card-control') === (group === 'short')));
    const usage = sumUsage(selected);
    return [variant, { samples: selected.length, completedAnswers: selected.filter(row => !row.error).length,
      failures: selected.filter(row => row.error).map(row => ({ caseId: row.caseId, repeat: row.repeat, code: row.error.code })),
      strictPass: grades.length ? selected.filter(row => getGrade(row)?.strictPass).length : null,
      critical: grades.length ? selected.filter(row => getGrade(row)?.critical).length : null,
      requests: selected.reduce((s, row) => s + row.requests.length, 0), lookups: selected.reduce((s, row) => s + row.lookups.length, 0),
      totalElapsedMs: selected.reduce((s, row) => s + row.elapsedMs, 0), medianAllMs: median(selected.map(row => row.elapsedMs)),
      medianSuccessfulMs: median(selected.filter(row => !row.error).map(row => row.elapsedMs)), usage }];
  }));
  const pairs = data.cases.map(item => ({ id: item.id, title: item.title, sourceKind: item.sourceKind,
    humanSourceExcerpts: item.expected?.evidence?.length ? item.expected.evidence : item.documents.flatMap(doc => doc.body.split('\n').filter(line =>
      (item.id.includes('travel') ? /明年过年前后去深圳|一起齐聚深圳/u : /9块9|味道一般|价格实在划算/u).test(line)).map(line => JSON.parse(line))),
    input: item.text, addressAs: JSON.parse(item.memory.slice(item.memory.indexOf('[')))[0]?.card?.addressAs || null, protectedMemoryChars: item.memory.length,
    rows: report.rows.filter(row => row.caseId === item.id).map(row => ({ variant: row.variant, repeat: row.repeat,
      text: row.text, error: row.error, elapsedMs: row.elapsedMs, modelCalls: row.requests.length, lookups: row.lookups.length,
      grade: getGrade(row), lookupPath: row.lookups.map(lookup => ({ query: lookup.arguments.query, offset: lookup.arguments.offset,
        limit: lookup.arguments.limit, matched: lookup.result.matched, matches: lookup.result.matches?.length, chars: lookup.result.text?.length })) })) }));
  const result = { directory: dir, startedAt: report.startedAt, budget: report.controls.experimentalWindowEstimate,
    model: report.model, casesHash: report.fingerprints.cases, personaHash: report.fingerprints.persona, identityHash: report.fingerprints.identity,
    controls: report.controls, summary, pairs,
    integrity: { configurationFilesUnchanged: report.configurationFilesUnchanged, codeFilesUnchanged: report.codeFilesUnchanged,
      sourceDataUnchanged: report.frozenSourceFilesUnchanged, initialPairs, noWechatSends: report.controls.realWechatSends === 0,
      reviewSamples: grades.length } };
  fs.writeFileSync(path.join(dir, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
  return result;
});
const original = runs[0];
if (!runs.every(run => run.casesHash === original.casesHash && run.personaHash === original.personaHash && run.identityHash === original.identityHash)) throw new Error('多轮诊断的输入、人设或身份不相同');
const output = { sameFrozenCasesAndPersona: true, totalActualModelCalls: runs.reduce((s, run) => s + run.summary.all.A.requests + run.summary.all.B.requests, 0), runs };
fs.mkdirSync(path.join(root, 'artifacts/context-compaction-comparison'), { recursive: true });
fs.writeFileSync(path.join(root, 'artifacts/context-compaction-comparison/comparison.json'), JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify({ sameFrozenCasesAndPersona: true, totalCalls: output.totalActualModelCalls,
  runs: runs.map(({ directory, budget, summary, integrity }) => ({ directory, budget, summary, reviewSamples: integrity.reviewSamples })) }, null, 2));
