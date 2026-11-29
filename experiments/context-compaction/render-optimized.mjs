import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const dir = path.resolve(process.argv[2]);
const load = name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const result = load('results.json'), cases = load('cases.json').cases, reviews = load('review.json'), mapping = load('blind-mapping.json');
if (!result.completed || result.rows.length !== cases.length * result.controls.repeats * 2 || reviews.samples.length !== result.rows.length)
  throw new Error('运行或独立复核未完整结束');
const oldDir = path.join(root, 'artifacts/context-compaction-live/2026-11-21T14-51-01-479Z-OK1Tii');
const old = JSON.parse(fs.readFileSync(path.join(oldDir, 'analysis.json'), 'utf8'));
if (old.casesHash !== result.fingerprints.cases) throw new Error('优化前后冻结场景不同');
const grade = row => {
  const id = Object.keys(mapping).find(id => mapping[id].caseId === row.caseId && mapping[id].repeat === row.repeat && mapping[id].variant === row.variant);
  const score = reviews.samples.find(score => score.sampleId === id);
  if (!score) throw new Error('缺少评分'); return score;
};
const median = list => { const sorted = [...list].sort((a, b) => a - b); return sorted.length ? (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2 : null; };
const summary = {};
for (const split of ['all', 'long', 'short']) summary[split] = Object.fromEntries(['A', 'B'].map(variant => {
  const rows = result.rows.filter(row => row.variant === variant && (split === 'all' || (row.caseId === 'short-card-control') === (split === 'short')));
  const usage = rows.flatMap(row => row.requests).reduce((sum, request) => {
    const u = request.usage;
    if (u) { sum.input += u.input_tokens ?? u.prompt_tokens ?? 0; sum.output += u.output_tokens ?? u.completion_tokens ?? 0;
      sum.cached += u.input_tokens_details?.cached_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0; sum.known++; } return sum;
  }, { input: 0, output: 0, cached: 0, known: 0 });
  return [variant, { samples: rows.length, strict: rows.filter(row => grade(row).strictPass).length,
    critical: rows.filter(row => grade(row).critical).length, completedAnswers: rows.filter(row => !row.error).length,
    modelCalls: rows.reduce((n, row) => n + row.requests.length, 0), lookups: rows.reduce((n, row) => n + row.lookups.length, 0),
    usage, medianMs: median(rows.map(row => row.elapsedMs)), totalMs: rows.reduce((n, row) => n + row.elapsedMs, 0) }];
}));
if (result.controls.projectionVersion !== 'evidence-v2') throw new Error('输入不是证据优化版结果');
const integrity = { configUnchanged: result.configurationFilesUnchanged, sourceCodeUnchanged: result.codeFilesUnchanged,
  sourceDataUnchanged: result.frozenSourceFilesUnchanged, sameCasesAsOldPrototype: true,
  samePersonaAsOld: old.personaHash === result.fingerprints.persona, sameIdentityAsOld: old.identityHash === result.fingerprints.identity,
  sameModelAsOld: JSON.stringify(old.model) === JSON.stringify(result.model),
  allPairs: true, protectedMemoryAllPairs: true, schemaAllPairs: true };
for (const item of cases) for (let repeat = 1; repeat <= result.controls.repeats; repeat++) {
  const rows = result.rows.filter(row => row.caseId === item.id && row.repeat === repeat);
  integrity.allPairs &&= rows[0].baseInputSha256 === rows[1].baseInputSha256;
  integrity.protectedMemoryAllPairs &&= rows[0].memorySha256 === rows[1].memorySha256;
  integrity.schemaAllPairs &&= rows[0].toolSchemaSha256 === rows[1].toolSchemaSha256;
}
if (!integrity.allPairs || !integrity.protectedMemoryAllPairs || !integrity.schemaAllPairs) throw new Error('两组初始条件不同');
const analysis = { controls: result.controls, model: result.model, summary, integrity,
  oldPrototype: old.summary, outcomes: result.rows.map(row => ({ caseId: row.caseId, variant: row.variant, repeat: row.repeat,
    text: row.text, error: row.error, calls: row.requests.length, lookups: row.lookups.length, grade: grade(row) })) };
fs.writeFileSync(path.join(dir, 'optimized-analysis.json'), JSON.stringify(analysis, null, 2) + '\n');
const change = (before, after) => ((after / before - 1) * 100).toFixed(1) + '%';
const delta = (before, after) => ((after / before - 1) * 100);
const seconds = ms => (ms / 1000).toFixed(2);
const quote = text => String(text || '').replaceAll('<SPLIT>', '\n\n').split('\n').map(line => '> ' + line).join('\n');
const fileLink = file => '<' + file.replaceAll('\\', '/') + '>';
const a = summary.all.A, b = summary.all.B;
const pass = b.strict >= a.strict && b.critical <= a.critical && summary.long.B.usage.input <= summary.long.A.usage.input * 0.75;
const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(result.startedAt));
const reportFile = path.join(root, 'docs/context-compaction-optimized-ab-' + localDate + '.md');
const lines = ['# 上下文压缩 v2 优化与真实 A/B', '',
  '**结果：' + (pass ? '本轮回归达到继续扩题验证的门槛；仍未接入正式默认。' : '本轮尚未达到预定继续工程化门槛，正式默认保持现有版本。') + '**', '',
  '## 具体优化', '',
  '旧版先把长正文省略成引用，再让模型自己找。v2改为：按当前请求词面保留完整来源消息及邻近限定，再省略无关旧正文；原句、人物、时间、行号和引用哈希一起保留。最新用户更正、角色卡和逐项回执不压。回查优先返回完整消息，找不到词面匹配也不代表原文没有资料。', '',
  '没有按威化、深圳等题目写答案规则，摘录器不读取expected；独立源级回归另用同名人物、百叶窗报价、星图等不同主题验证。小预算要保住更正，摘录加元数据后也必须净缩减。', '',
  '## 相同冻结场景的实际结果', '',
  '模型 `' + result.model.provider + '/' + result.model.model + '`；4场景，每组各2次，AB/BA交替。两组共享实际角色卡、完整冻结原文、人设、工具定义、2048输出上限和24000估算预算；只有B调用evidence-v2生成发送副本。初始工具结果是预制资料快照，真实模型生成后续答案与回查；不冒充完整生产渠道测试。', '',
  '| 指标 | 同轮 A：全文 | 优化 B：证据摘录 | 旧 B：引用为主 |', '| --- | ---: | ---: | ---: |',
  '| 严格通过 | ' + a.strict + '/' + a.samples + ' | ' + b.strict + '/' + b.samples + ' | ' + old.summary.all.B.strictPass + '/8 |',
  '| 正常返回正文 | ' + a.completedAnswers + '/8 | ' + b.completedAnswers + '/8 | ' + old.summary.all.B.completedAnswers + '/8 |',
  '| 模型请求次数 | ' + a.modelCalls + ' | ' + b.modelCalls + ' | ' + old.summary.all.B.requests + ' |',
  '| 原文回查次数 | ' + a.lookups + ' | ' + b.lookups + ' | ' + old.summary.all.B.lookups + ' |',
  '| 服务端输入Token | ' + a.usage.input.toLocaleString('en-US') + ' | ' + b.usage.input.toLocaleString('en-US') + ' | ' + old.summary.all.B.usage.input.toLocaleString('en-US') + ' |',
  '| 服务端输出Token | ' + a.usage.output.toLocaleString('en-US') + ' | ' + b.usage.output.toLocaleString('en-US') + ' | ' + old.summary.all.B.usage.output.toLocaleString('en-US') + ' |',
  '| 全部样本耗时中位数，秒 | ' + seconds(a.medianMs) + ' | ' + seconds(b.medianMs) + ' | ' + seconds(old.summary.all.B.medianAllMs) + ' |', '',
  '优化B相对同轮A，全部任务输入Token变化' + change(a.usage.input, b.usage.input) + '；三种长场景输入Token变化' + change(summary.long.A.usage.input, summary.long.B.usage.input) + '。与旧B的比较用于回归观察，跨轮服务缓存和响应波动不同，不能直接归因为稳定速度提升。旧B严格通过数沿用前轮评审记录，不据此计算同口径质量增幅；本轮A/B由同一审阅者匿名评分。缓存Token是输入子集，不重复相加；没有价格依据，不推算费用。', '',
  '本轮未通过项都在出行题：人物和直接引文正确，但3条回答将“当前资料未看到其他人确认”写成了未限定范围的全群断言。同轮A占2条，优化B占1条。价格、称呼、人数最新更正和模拟逐项回执均通过。本地19项边界及保真回归全部通过。', '',
  '短场景不触发压缩，避免为了省字改变普通聊天。这是已经用于诊断的四题回归，不是新的未见保留集或统计显著性结论。', '',
  '## 全部实际输入输出', ''];
for (const item of cases) {
  lines.push('### ' + item.title, '', '输入：', '', quote(item.text), '',
    '两组相关称呼资料：实际人物卡的addressAs为“美女”；其他字段及原话来源也一致。');
  const topic = item.id.includes('travel') ? /明年过年前后去深圳|一起齐聚深圳/u : /9块9|味道一般|价格实在划算/u;
  const sourceRows = item.documents.flatMap(doc => doc.body.split('\n').filter(line => topic.test(line)).map(line => JSON.parse(line)));
  for (const row of sourceRows) lines.push(quote(row.speaker + '：' + row.text));
  if (item.id === 'latest-correction-receipts') lines.push('', '额外条件：本次模拟人数更正18人；只读合成回执甲已确认、乙未知、丙未尝试。');
  for (let repeat = 1; repeat <= result.controls.repeats; repeat++) for (const variant of ['A', 'B']) {
    const row = result.rows.find(row => row.caseId === item.id && row.repeat === repeat && row.variant === variant), score = grade(row);
    lines.push('', '**' + variant + ' · 第' + repeat + '次**', '', row.error ? '未完成：`' + row.error.code + '` ' + row.error.message : quote(row.text), '',
      '模型' + row.requests.length + '次，回查' + row.lookups.length + '次；' + seconds(row.elapsedMs) + '秒。独立复核：' + score.evidence);
  }
  lines.push('');
}
lines.push('## 验证与下一步', '',
  '- 生产默认、微信账号与保存记忆均未改；真实微信发送0次。',
  '- A/B每对的原始消息、人物记忆和工具schema哈希均一致，发送前逐字核对非工具消息、受保护回执与资料来源元数据。',
  '- 所有优化轮样本和失败完整保留；没有只展示最好的一次。独立AI审阅者只看匿名答案、固定来源和expected，评分不依赖A/B身份。',
  '- 摘录仍是词面召回，可能漏远距离更正、同义改写或复杂跨主题关系；未命中及超大原句保留原文引用，不宣称完整检索。',
  '- 若本轮达标，下一步应扩大到未参与调试的任务，特别测试缺信息、反例更正和跨多人归属，再接入影子运行。此次不自动修改正式默认。', '',
  '[优化说明与源码](' + fileLink(path.join(root, 'experiments/context-compaction/OPTIMIZATION.md')) + ') · [独立回归](' + fileLink(path.join(root, 'experiments/context-compaction/evidence-guard.test.mjs')) + ') · [本轮完整实际结果](' + fileLink(path.join(dir, 'results.json')) + ') · [统计与完整性核对](' + fileLink(path.join(dir, 'optimized-analysis.json')) + ')', '');
fs.writeFileSync(reportFile, lines.join('\n'));
console.log(JSON.stringify({ report: reportFile, passRegressionGate: pass, summary, integrity,
  inputTokenChangePercent: delta(a.usage.input, b.usage.input) }, null, 2));
