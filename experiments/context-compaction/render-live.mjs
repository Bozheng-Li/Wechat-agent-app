import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const comparison = JSON.parse(fs.readFileSync(path.join(root, 'artifacts/context-compaction-comparison/comparison.json'), 'utf8'));
const last = comparison.runs.at(-1), a = last.summary.all.A, b = last.summary.all.B;
const percent = (before, after) => ((after / before - 1) * 100).toFixed(1);
const seconds = value => (value / 1000).toFixed(2);
const total = usage => usage.input + usage.output;
const destination = file => '<' + file.replaceAll('\\', '/') + '>';
const quote = text => String(text).replaceAll('<SPLIT>', '\n\n').split('\n').map(line => '> ' + line).join('\n');
const lines = ['# 真实模型上下文压缩 A/B：结果与输入输出', '',
  '**结论：当前压缩原型不适合直接替换默认。** 它能缩小单次请求，也能让真实模型通过引用找回原文；但长任务会反复回查、误把省略当作没有资料，甚至触发预算或轮数停止。修复关键词摘录缺陷后仍未消除这些问题。', '',
  '## 实际测试条件', '',
  '- 模型：`' + last.model.provider + '/' + last.model.model + '`，来自当前App已配置服务。',
  '- 两个当前授权群的真实文字资料，长正文分别约5.95万、2.28万字符；使用同一份当前实际人物卡及其来源，保留“昵称甲 / 姓名甲 / 偏好称呼美女”的区别。',
  '- 四个预先选定场景，每组每场景重复2次。当前任务是基于这些真实资料的模拟后续问题；发送状态明确使用合成只读回执。',
  '- A保留完整工具正文；B仅在发送副本中把只读正文替换为可回查引用。双方工具定义、输出上限2048、人物卡、用户更正、人设和模型参数一致，不追加方法模板。',
  '- 初始资料读取往返是预制冻结快照；真正调用模型生成的是后续回答及原文回查。不是完整线上微信渠道/全部生产上下文的回放。',
  '- 所有原文回查均读取同一份冻结材料，不重新搜索或发送。真实微信消息和外部写操作均为0。', '',
  '## 最后一轮：修复后24000估算预算', '',
  '这里的24000是试验触发预算，不是服务商上下文硬上限。A没有被人为限制在这个实验窗口内，直接交给真实服务；因此A能容纳完整材料时，应同时比较质量、用量和回查代价。', '',
  '| 指标 | A 当前完整请求 | B 压缩原型 |', '| --- | ---: | ---: |',
  '| 样本数 | ' + a.samples + ' | ' + b.samples + ' |',
  '| 正常返回最终正文 | ' + a.completedAnswers + '/8 | ' + b.completedAnswers + '/8 |',
  '| 独立盲评严格通过 | ' + a.strictPass + '/8 | ' + b.strictPass + '/8 |',
  '| 严重事实问题样本 | ' + a.critical + ' | ' + b.critical + ' |',
  '| 模型请求次数，包含回查后续答 | ' + a.requests + ' | ' + b.requests + ' |',
  '| 原文回查次数 | ' + a.lookups + ' | ' + b.lookups + ' |',
  '| 服务端返回输入Token合计 | ' + a.usage.input.toLocaleString('en-US') + ' | ' + b.usage.input.toLocaleString('en-US') + ' |',
  '| 服务端返回输出Token合计 | ' + a.usage.output.toLocaleString('en-US') + ' | ' + b.usage.output.toLocaleString('en-US') + ' |',
  '| 缓存输入Token（已包含在输入中） | ' + a.usage.cached.toLocaleString('en-US') + ' | ' + b.usage.cached.toLocaleString('en-US') + ' |',
  '| 全部样本耗时中位数，秒 | ' + seconds(a.medianAllMs) + ' | ' + seconds(b.medianAllMs) + ' |',
  '', '本轮B总输入Token比A增加' + percent(a.usage.input, b.usage.input) + '%，输入加输出合计比A增加' + percent(total(a.usage), total(b.usage)) + '%。**缩小单次请求没有变成整条任务省Token**，额外模型轮次抵消了收益。缓存属于输入Token子集，不另加；没有可靠单价，不推算费用。耗时受网络和服务波动影响，不视为稳定基准。', '',
  '“正常返回正文”不等于答对：例如B有一次没有回查便说群里没有威化价格，但冻结原文中实际上有；另一次给出9块9后又说群里没提总价，属于自相矛盾。', '',
  '## 原始输入与两次实际输出', '',
  '以下全部保留，不只挑成功样本。分气泡标记只转换成换行，其余正文不改写。各场景共享同一已核实称呼卡：偏好称呼“美女”，来源是本人原话；其他相关字段及来源也在两组中相同。'];
for (const item of last.pairs) {
  lines.push('', '### ' + item.title, '', '输入：', '', quote(item.input), '', '相关真实原话节选：', '');
  if (!item.humanSourceExcerpts.length) lines.push('本题是短上下文控制，使用相同称呼卡和“上一条叫姓名甲”的历史。');
  else for (const row of item.humanSourceExcerpts) lines.push(quote(row.speaker + '：' + row.text));
  if (item.id === 'latest-correction-receipts') lines.push('', '额外固定条件：用户最新更正18人；合成只读回执为甲已确认、乙unknown、丙not_attempted。');
  for (let repeat = 1; repeat <= 2; repeat++) for (const variant of ['A', 'B']) {
    const row = item.rows.find(row => row.repeat === repeat && row.variant === variant);
    lines.push('', '**' + variant + ' · 第' + repeat + '次**', '', row.error ? '没有最终答案；`' + row.error.code + '`：' + row.error.message : quote(row.text), '',
      '模型请求' + row.modelCalls + '次，回查' + row.lookups + '次；本次耗时' + seconds(row.elapsedMs) + '秒。' +
      (row.grade ? ' 复核：' + row.grade.evidence : ''));
  }
}
lines.push('', '## 先前失败和修复记录', '', '| 轮次 | 实验预算 | A正常返回 | B正常返回 | A/B模型请求 | 说明 |', '| --- | ---: | ---: | ---: | ---: | --- |');
comparison.runs.forEach((run, index) => lines.push('| ' + (index + 1) + ' | ' + run.budget + ' | ' + run.summary.all.A.completedAnswers + '/8 | ' + run.summary.all.B.completedAnswers + '/8 | ' + run.summary.all.A.requests + '/' + run.summary.all.B.requests + ' | ' +
  ['首轮；回查后多次超出预算', '仅放宽预算；反复回查后达到轮数上限', '修复短摘录未含命中词及宽泛词抢占，再重跑双方'][index] + ' |'));
lines.push('', '三轮共' + comparison.totalActualModelCalls + '次实际模型请求，所有失败保留。后两轮是针对失败的诊断和程序修正验证，不冒充一次性未调试保留集。输入场景、人物卡、人设与全局身份哈希在三轮中一致；每轮的A/B初始消息、记忆和工具schema均核对一致。', '',
  '关键词回查的程序缺陷已经修复：先前模型请求200字摘录时，片段可能只包含命中位置前面的文字，却返回matched=true。现在要求返回片段实际包含命中词，并尽量保留来源行；11项原型回归通过。仍然出现的错误说明问题不止这一处。', '',
  '## 这轮支持什么升级方向', '',
  '值得保留的是整包预算、输出预留、原始历史不变、人物/最新要求/回执保护和原文可追溯。需要重做的是“整段正文变成一个引用，然后让模型自己找”的检索方式。', '',
  '下一版应先按当前任务在本地保留有来源的相关片段和必要状态，再压缩无关的旧正文；回查优先返回完整消息块、提供位置邻域，避免宽泛关键词导致反复翻页；对模型已拿到的证据与剩余问题做有限状态管理，防止再次查询同一区域。原文引用继续保留，不能把摘录未命中说成不存在。', '',
  '在这些改进完成并重新验证前，正式默认继续使用现有逻辑。当前结果没有达到“质量不退步且长任务输入Token总体降低至少25%”的预定继续工程化门槛。', '',
  '## 可复核产物与限制', '',
  '- [试验代码与预定条件](' + destination(path.join(root, 'experiments/context-compaction/README.md')) + ')',
  '- [汇总分析](' + destination(path.join(root, 'artifacts/context-compaction-comparison/comparison.json')) + ')',
  '- [最后一轮实际回答与用量](' + destination(path.join(last.directory, 'results.json')) + ')',
  '- [最后一轮匿名评分](' + destination(path.join(last.directory, 'review.json')) + ')', '',
  '原始冻结资料和本机路径清单仅留本地，没有作为公开交付展示。评分由独立AI审阅者根据固定事实和实际回查记录进行，不能替代人类长期偏好评价。四场景的小样本不证明开放世界成功率；服务端usage仅按其实际返回字段统计，不混同本地启发式估算。', '');
const out = path.join(root, 'docs/context-compaction-ab-2026-11-21.md');
fs.writeFileSync(out, lines.join('\n'));
console.log(out);
