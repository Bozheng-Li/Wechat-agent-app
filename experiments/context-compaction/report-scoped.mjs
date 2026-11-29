import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const dir = path.resolve(process.argv[2]);
const docArg = process.argv[3] || 'docs/context-compaction-scoped-ab-2026-11-22.md';
const labelNote = process.argv[4] || '';
const read = name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const result = read('results.json'), data = read('cases.json'), mapping = read('blind-mapping.json');
const review = read('review.json');
assert(result.completed, 'run must complete');
const variants = Object.keys(result.summary), grades = review.samples;
assert.equal(grades.length, result.rows.length);
assert.equal(new Set(grades.map(g => g.sampleId)).size, result.rows.length);
const hash = value => createHash('sha256').update(value).digest('hex');
assert.equal(hash(fs.readFileSync(path.join(dir, 'cases.json'))), result.fingerprints.cases);
const grade = row => {
  const entry = Object.entries(mapping).find(([, item]) => item.caseId === row.caseId && item.variant === row.variant && item.repeat === row.repeat);
  assert(entry, 'missing mapping');
  const item = grades.find(g => g.sampleId === entry[0]); assert(item, 'missing review');
  return item;
};
for (const row of result.rows) {
  const g = grade(row), item = data.cases.find(item => item.id === row.caseId);
  assert.deepEqual([...g.criteria.map(c => c.id)].sort(), [...item.expected.criteria.map(c => c.id)].sort(), 'all criteria must be graded exactly once');
  assert(g.criteria.every(c => ['pass', 'fail', 'not-applicable'].includes(c.status)));
  assert.equal(typeof g.strictPass, 'boolean'); assert.equal(typeof g.critical, 'boolean');
  if (g.strictPass) assert(!row.error && g.criteria.every(c => c.status !== 'fail'), 'strict pass cannot contain failed criteria');
}
const integrity = data.cases.flatMap(item => Array.from({ length: result.controls.repeats }, (_, i) => {
  const rows = result.rows.filter(row => row.caseId === item.id && row.repeat === i + 1);
  assert.equal(rows.length, variants.length);
  for (const key of ['baseInputSha256', 'toolSchemaSha256', 'memorySha256']) assert.equal(new Set(rows.map(row => row[key])).size, 1, key);
  return { caseId: item.id, repeat: i+1, sameInputSchemaMemory: true };
}));
const summary = Object.fromEntries(variants.map(variant => {
  const rows = result.rows.filter(row => row.variant === variant);
  return [variant, { ...result.summary[variant], strictPass: rows.filter(row => !row.error && grade(row).strictPass).length,
    critical: rows.filter(row => grade(row).critical).length }];
}));
const reduction = 1 - summary.B.usage.input / summary.A.usage.input;
const gate = summary.B.strictPass >= summary.A.strictPass && summary.B.critical <= summary.A.critical && reduction >= 0.25 &&
  result.configurationFilesUnchanged && result.frozenSourceFilesUnchanged && result.codeFilesUnchanged;
const analysis = { summary, inputReductionVsA: reduction, continuationGateMet: gate, integrity,
  configurationFilesUnchanged: result.configurationFilesUnchanged, sourceFilesUnchanged: result.frozenSourceFilesUnchanged,
  codeFilesUnchanged: result.codeFilesUnchanged, actualCalls: result.totalModelCalls };
fs.writeFileSync(path.join(dir, 'scoped-analysis.json'), JSON.stringify(analysis, null, 2)+'\n');
const lines = [`# ${labelNote || '上下文压缩第三版：冻结合成场景真实对照'}`, '',
  `真实模型：${result.model.provider}/${result.model.model}；6道长场景，每组各${result.controls.repeats}次，共${result.rows.length}个样本。全部保留。`, '',
  '**A 为完整正文，V2 为上一版摘录算法参考，B 为第三版范围与更正感知候选。未修改正式默认。**', '',
  `实验目录：\`${dir.replaceAll('\\','/')}\`。`, '',
  '|指标|完整A|参考V2|候选B|', '|---|---:|---:|---:|'];
for (const [label, get] of [
  ['严格通过', s => `${s.strictPass}/${s.samples}`], ['严重问题样本', s => s.critical],
  ['运行失败', s => s.failures], ['模型请求数', s => s.modelCalls], ['原文回查数', s => s.lookups],
  ['输入Token', s => s.usage.input], ['输出Token', s => s.usage.output], ['缓存输入Token（输入子集）', s => s.usage.cached],
  ['正常样本耗时中位数/秒', s => s.medianMs == null ? 'n/a' : (s.medianMs/1000).toFixed(2)],
]) lines.push(`|${label}|${['A','V2','B'].map(v => get(summary[v])).join('|')}|`);
lines.push('', '## 分场景严格通过', '', '|场景|完整A|参考V2|候选B|', '|---|---:|---:|---:|');
for (const item of data.cases) lines.push(`|${item.title}|${['A','V2','B'].map(variant => result.rows.filter(row => row.caseId === item.id && row.variant === variant && !row.error && grade(row).strictPass).length + '/' + result.controls.repeats).join('|')}|`);
lines.push('', `B 相对 A 的全部请求输入Token变化：${(-reduction*100).toFixed(1)}%。`, '',
  `继续工程化门槛：${gate ? '达到' : '未达到'}。门槛为严格通过不低于A、严重问题不增加、长任务输入Token至少下降25%，且配置与代码完整性成立。`, '',
  '## 实验与结论边界', '',
  '- 这是纯合成长群聊冻结快照续跑；真实模型生成回答及回查。没有真实微信发送、发布、任务创建或记忆写入。',
  '- 场景在原会话独立起草，但本次整合者已读过；若为本轮源码修改后的第二次运行，则属于同一批已见过题目的回归，不能称为新盲测集。',
  '- 三组工具schema完全相同；V2使用本轮共同工具描述，不是上一轮提示词字节级复刻。',
  '- 6道独立题的重复不是12道独立题。小样本不证明统计显著优势或线上成功率。',
  '- 用量为服务端usage累计，含所有回查续轮。缓存输入不重复相加；缺少可靠价格表，不推算金额。耗时受网络及缓存影响。',
  '- 评分为独立AI按匿名样本与固定证据逐项复核，不等于真人偏好实验。即使达到门槛，也只支持继续影子工程化，不自动上线。', '',
  `完整性：配置未变=${result.configurationFilesUnchanged}，冻结来源未变=${result.frozenSourceFilesUnchanged}，运行源码未变=${result.codeFilesUnchanged}；${integrity.length}组输入/记忆/schema一致性校验通过。`, '',
  '## 逐题全部输入输出', '');
for (const item of data.cases) {
  lines.push(`### ${item.title}`, '', '**当前请求**', '', '> '+item.text, '', '**完整冻结人物卡输入**', '', '```text', item.memory, '```', '', '**评分证据原话**', '');
  for (const evidence of item.expected.evidence || []) lines.push(`- 第${evidence.line}行，${evidence.speaker}（${evidence.speakerId}）：${evidence.quote}`);
  lines.push('', '**回执输入**', '', '```json', JSON.stringify(item.frozenReceipts, null, 2), '```', '');
  for (let repeat=1;repeat<=result.controls.repeats;repeat++) for (const variant of ['A','V2','B']) {
    const row = result.rows.find(row => row.caseId === item.id && row.variant === variant && row.repeat === repeat), g = grade(row);
    lines.push(`#### ${variant} · 第${repeat}次`, '', '```text', row.text || '[没有最终回答]', '```', '',
      `严格通过：${g.strictPass}；严重问题：${g.critical}；模型请求${row.requests.length}次，回查${row.lookups.length}次，耗时${(row.elapsedMs/1000).toFixed(2)}秒。`, '');
    if (row.error) lines.push('运行错误：'+JSON.stringify(row.error), '');
    lines.push('复核：'+(g.notes || ''), '');
    for (const criterion of g.criteria || []) if (criterion.status === 'fail') lines.push(`- 未通过 ${criterion.id}：${criterion.rationale}`);
    lines.push('');
  }
}
lines.push('## 可复核材料', '');
for (const [name, label] of [['cases.json','全部冻结输入（含完整长正文）'],['results.json','全部真实输出/usage/回查'],['review.json','匿名评分'],['scoped-analysis.json','统计与完整性'],['source-manifest.json','冻结源码哈希']])
  lines.push(`- [${label}](<${path.join(dir,name).replaceAll('\\','/')}>)`);
const reportFile = path.resolve(docArg);
fs.writeFileSync(reportFile, lines.join('\n')+'\n');
console.log(JSON.stringify({ reportFile, ...analysis }, null, 2));
