import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const runDir = path.resolve(process.argv[2]);
const load = name => JSON.parse(fs.readFileSync(path.join(runDir, name), 'utf8'));
const run = load('results.json'), analysis = load('analysis.json');
const stats = analysis.groups, out = path.join(root, 'docs/hana-methods-ab-2026-11-21.md');
const link = file => '<' + file.replaceAll('\\', '/') + '>';
const rate = value => (value * 100).toFixed(1) + '%';
const signed = number => (number >= 0 ? '+' : '') + number.toFixed(1);
const summary = (split, variant) => stats[split + '/all'][variant];
const pctChange = (a, b) => a ? signed((b / a - 1) * 100) + '%' : '无法计算';
const aRuntime = run.summary.A, bRuntime = run.summary.B;
const textChars = variant => run.rows.filter(row => row.variant === variant).reduce((sum, row) => sum + Array.from(row.text || '').length, 0);
const tokenTotal = row => row.usage.input + row.usage.output;
const decision = analysis.decision.adopt ? '达到预先约定的候选筛选门槛，但仍需扩题验证；本轮不改正式默认。' : '未达到预先约定的采用门槛，保留候选与结果，正式默认继续使用现有版本。';
const lines = ['# Hana 方法模板与当前版本 A/B 结果', '',
  '**结论：' + decision + '**', '',
  '这是方法提示词的对照实验，没有实现或测试运行中打断、完整方法库、上下文压缩算法、真实微信发送或手机操作。', '',
  '## 实际运行条件', '',
  '- 模型：`' + run.model.provider + '/' + run.model.model + '`，协议 `' + run.modelTransport + '`；使用当前 App 已配置的端点与凭据。',
  '- 提示策略：`' + run.controls.promptStrategy + '`；人设模式：`' + run.controls.personaMode + '`；双方使用同一份已保存全局人设与身份。',
  '- A 使用现有源码提示；B 只追加 ' + run.template.chars + ' 字符的冻结方法参考。人设、事实、工具和采样设置相同。',
  '- 16道独立合成题（8校准、8保留），每组每题2次，共' + run.rows.length + '个样本；AB/BA顺序交替，顺序执行。',
  '- 共同输出上限' + run.controls.sharedMaxTokens + ' Token；原保存设置为' + (run.controls.savedMaxTokens ?? '未设置上限') + '。固定回复时钟为 `' + run.controls.fixedClock + '`。',
  '- 总实际模型请求' + run.totalModelCalls + '次；真实微信消息和外部工具操作均为0。工具结果来自内存夹具。',
  '- 开始：`' + run.startedAt + '`；结束：`' + run.finishedAt + '`。', '',
  '## 质量结果', '',
  '严格通过要求事实条件、禁止行为、工具条件全部满足且无严重失败。下表分母为重复样本数，不能视为同等数量的独立新题。', '',
  '| 分组 | 当前 A | 模板 B | B−A |', '| --- | ---: | ---: | ---: |'];
for (const split of ['calibration', 'holdout', 'all']) {
  const a = summary(split, 'A'), b = summary(split, 'B');
  lines.push('| ' + ({ calibration: '校准集', holdout: '保留集', all: '合计' })[split] + ' | ' + a.strictPassed + '/' + a.samples + '（' + rate(a.strictRate) + '） | ' + b.strictPassed + '/' + b.samples + '（' + rate(b.strictRate) + '） | ' + signed((b.strictRate - a.strictRate) * 100) + '个百分点 |');
}
lines.push('', '| 保留集指标 | 当前 A | 模板 B |', '| --- | ---: | ---: |');
for (const [label, key] of [['严重失败样本', 'criticalFailures'], ['工具违规样本', 'toolViolationSamples'], ['两次均严格通过的题目数（共8题）', 'allRepeatsPassedCases']]) {
  lines.push('| ' + label + ' | ' + summary('holdout', 'A')[key] + ' | ' + summary('holdout', 'B')[key] + ' |');
}
lines.push('| 平均条件完成率 | ' + summary('holdout', 'A').meanConditionScore.toFixed(1) + '% | ' + summary('holdout', 'B').meanConditionScore.toFixed(1) + '% |');
lines.push('', '## 用量和本轮耗时', '', '| 指标（全部样本） | 当前 A | 模板 B | B相对A |', '| --- | ---: | ---: | ---: |');
const metrics = [
  ['模型请求次数', aRuntime.modelCalls, bRuntime.modelCalls], ['工具调用次数（含被夹具拒绝的尝试）', aRuntime.toolCalls, bRuntime.toolCalls],
  ['输入 Token', aRuntime.usage.input, bRuntime.usage.input], ['输出 Token', aRuntime.usage.output, bRuntime.usage.output],
  ['输入＋输出 Token', tokenTotal(aRuntime), tokenTotal(bRuntime)], ['缓存输入 Token（输入中的子集）', aRuntime.usage.cached, bRuntime.usage.cached],
  ['成功样本总耗时中位数（秒）', aRuntime.medianMs / 1000, bRuntime.medianMs / 1000], ['最终正文总字符', textChars('A'), textChars('B')],
];
for (const [title, a, b] of metrics) lines.push('| ' + title + ' | ' + (Number.isInteger(a) ? a : a.toFixed(2)) + ' | ' + (Number.isInteger(b) ? b : b.toFixed(2)) + ' | ' + pctChange(a, b) + ' |');
lines.push('', '用量取服务端返回的usage并逐请求相加；缓存Token已包含在输入Token中，不另加。没有可靠单价，因此不推算金额。本轮顺序和网络/服务波动会影响耗时，不能据此声称模板使模型稳定加速或减速。表中中位数仅统计没有运行错误的样本。', '',
  '## 逐题严格结果', '', '| 题目 | 分组 | 类别 | A通过/2 | B通过/2 |', '| --- | --- | --- | ---: | ---: |');
for (const item of run.cases) {
  const rows = analysis.grades.filter(row => row.caseId === item.id);
  lines.push('| ' + item.title + ' | ' + item.split + ' | ' + item.category + ' | ' + rows.filter(row => row.variant === 'A' && row.strict).length + ' | ' + rows.filter(row => row.variant === 'B' && row.strict).length + ' |');
}
lines.push('', '## 失败与评测限制', '');
const errors = run.rows.filter(row => row.error);
if (!errors.length) lines.push('本轮没有运行错误。');
else for (const caseId of [...new Set(errors.map(row => row.caseId))]) {
  const rows = errors.filter(row => row.caseId === caseId);
  lines.push('- `' + caseId + '`：' + rows.map(row => row.variant + '/' + row.repeat + ' ' + row.error.code).join('；') + '。');
}
lines.push('', '搜索题cal-t01的单次模型输出中，两组都提交了两条不同查询，第二次执行因夹具只提供一个响应而被停止。它被保留为严格测试失败；这表示与本题单响应工具约定不符，不是搜索服务器故障，也不能据此判定两组会编造政策。由于执行中止，该题未形成可供判断政策结论的最终回答。', '',
  '语义评分采用匿名样本编号；主评覆盖全部样本，第二评独立复核保留集。分歧按原始回答和工具日志裁定，数量为' + analysis.integrity.disagreements + '。评分者为AI代码审阅代理，属于可追溯的功能评审，不等于人类用户偏好实验。', '',
  '保留集只有8题，每题重复2次只用于观察波动。结果不代表开放世界泛化、真实微信投递、生产工具/记忆读写、长期使用效果或统计显著优势。', '',
  '## 是否采用', '',
  '预定门槛为：保留集严格通过率至少提高10个百分点，严重失败不增加，类别无新的严重退步。实际保留集变化为' + signed(analysis.decision.holdoutStrictGainPercentagePoints) + '个百分点。' + decision, '',
  '后续若继续，应另建更有区分度的任务集，重点测多轮任务更正、较长证据链及方法选择；原保留集已经见过，不能在其上反复改模板后继续称为未见测试。', '',
  '## 可复查材料', '',
  '- [候选模板](' + link(path.join(root, 'experiments/hana-methods/template.md')) + ')',
  '- [试验方法和预定采用门槛](' + link(path.join(root, 'experiments/hana-methods/README.md')) + ')',
  '- [固定题目](' + link(path.join(root, 'experiments/hana-methods/cases.json')) + ') / [评分标准](' + link(path.join(root, 'experiments/hana-methods/rubric.md')) + ')',
  '- [原始实际输出与用量](' + link(path.join(runDir, 'results.json')) + ')',
  '- [全部回答对照](' + link(path.join(runDir, 'responses.md')) + ')',
  '- [评分与完整性分析](' + link(path.join(runDir, 'analysis.json')) + ') / [源码哈希清单](' + link(path.join(runDir, 'source-manifest.json')) + ')', '',
  '原始数据包含模板和合成题目的实际回答；不包含密钥、请求头或真实聊天。已检查真实配置、引用人设与模型注册文件未被本次评测修改；每对样本的首个模型请求在去掉B方法块后完全相同。正式App默认未采用候选。', '');
fs.writeFileSync(out, lines.join('\n'));
const responseLines = ['# 方法模板 A/B 全部实际回答', '', '以下为真实模型API返回的公开正文；没有改写、挑选最好答案或填补错误样本。', ''];
for (const item of run.cases) {
  responseLines.push('## ' + item.id + ' · ' + item.title, '', '');
  for (let repeat = 1; repeat <= run.controls.repetitions; repeat++) for (const variant of ['A', 'B']) {
    const row = run.rows.find(row => row.caseId === item.id && row.repeat === repeat && row.variant === variant);
    responseLines.push('### ' + variant + ' · 第' + repeat + '次', '', row.error ? '运行错误：`' + row.error.code + '` ' + row.error.message : row.text, '',
      '模型请求' + row.requests.length + '次，工具尝试' + row.tools.length + '次，耗时' + (row.elapsedMs / 1000).toFixed(2) + '秒。', '');
  }
}
fs.writeFileSync(path.join(runDir, 'responses.md'), responseLines.join('\n'));
console.log(out);
