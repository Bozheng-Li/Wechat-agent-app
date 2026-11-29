import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(process.argv[2]);
const cases = JSON.parse(fs.readFileSync(path.join(dir, 'cases.json'), 'utf8'));
const result = JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'));
const auto = JSON.parse(fs.readFileSync(path.join(dir, 'auto-review.json'), 'utf8'));
const rows = auto.byVariant;
const reduction = 1 - rows.B.input / rows.A.input;
const v2reduction = 1 - rows.V2.input / rows.A.input;
const lines = [
  '# 真实群聊回放：完整正文 vs 两种压缩',
  '',
  `真实模型：${result.model.provider}/${result.model.model}；${cases.cases.length} 道真实任务，取自 ${cases.groupCount} 个当前已授权微信群；每组各 ${result.controls.repeats} 次，共 ${result.rows.length} 个样本。全部保留。`,
  '',
  '**这是真实群聊文字数据，不是合成场景。** 未修改生产默认，未发送任何微信消息。',
  '',
  '|指标|完整A|参考V2|候选B|',
  '|---|---:|---:|---:|',
  `|严格通过（逐字自动核验）|${rows.A.strictPass}/${rows.A.samples}|${rows.V2.strictPass}/${rows.V2.samples}|${rows.B.strictPass}/${rows.B.samples}|`,
  `|原话命中|${rows.A.quoteHit}|${rows.V2.quoteHit}|${rows.B.quoteHit}|`,
  `|发言人归属正确|${rows.A.attribution}|${rows.V2.attribution}|${rows.B.attribution}|`,
  `|运行失败|${rows.A.errors}|${rows.V2.errors}|${rows.B.errors}|`,
  `|模型请求数|${rows.A.calls}|${rows.V2.calls}|${rows.B.calls}|`,
  `|原文回查数|${rows.A.lookups}|${rows.V2.lookups}|${rows.B.lookups}|`,
  `|输入Token|${rows.A.input}|${rows.V2.input}|${rows.B.input}|`,
  '',
  `B 相对 A 输入Token变化：${(-reduction * 100).toFixed(1)}%；V2 相对 A：${(-v2reduction * 100).toFixed(1)}%。`,
  '',
  '## 判分方式',
  '',
  '每道题锚定一句真实的群聊原话（自然断句的句首片段），要求回答引出该原话并说明发言人。判分完全由程序执行：',
  '',
  '- `quote`：回答中去掉空白后必须包含锚点原文。',
  '- `attribution`：必须出现正确发言人，且不能把原话记在别人名下。',
  '- `scope`：不得出现运行错误。',
  '',
  '因此这轮**没有主观语义评分**，不存在评分者偏好影响。原话、发言人、锚点全部来自真实记录，已脱敏为「成员N」。',
  '',
  '## 这轮证明了什么、没证明什么',
  '',
  '**证明了**：在真实群聊长资料上，两种压缩都不掉召回——24 个样本原话与归属全部正确，且输入 Token 减少约三成。这是第一次在真实数据上确认“压缩没有把关键原话压丢”。',
  '',
  '**没有证明**：这轮题目区分度低。锚点原话直接写在提问里，等于让模型做一次带提示的定位，三个组都能轻松做对（三组回答几乎逐字相同）。所以：',
  '',
  '- 不能据此说 B 比 A 或 v2 质量更好；三组打平。',
  '- 也不能据此认定已经达到上线标准；它只排除了“真实数据上明显退化”这一项。',
  '',
  '## 样本规模的现实限制',
  '',
  '原计划做 8 道真实任务，实际只能稳定产出 4 道，原因是真实群聊里可自动核验的事实很稀疏：6 个已授权群合计只有约 12 条带具体数字的消息，且多为生日提醒。硬凑就会回到“自己编写答案”，那比少做几题更糟。剩余 2 个群消息量太少（35 条、14 条），不具备长任务条件。',
  '',
  '## 结论与建议',
  '',
  '1. 真实数据上未发现退化，可以进入影子阶段，但**不要**现在打开默认。',
  '2. 影子阶段只记录：在不改变真实发送的前提下，记录若启用会省略哪些记录、估算差异。它需要改生产代码路径，应单独批准后做。',
  '3. 若后续要灰度，限定在“明确只读、单条工具结果超过 6000 字符”的长任务，短聊天完全不碰。',
  '4. 想证明质量优势，需要另一类题目：答案不在提问里出现、需要跨多条消息推断。这类题无法自动判分，必须人工或独立模型评分。',
  '',
  '## 可复核材料',
  '',
  `- [全部冻结输入（含真实长正文）](<${path.join(dir, 'cases.json').replaceAll('\\', '/')}>)`,
  `- [全部真实输出与用量](<${path.join(dir, 'results.json').replaceAll('\\', '/')}>)`,
  `- [逐字自动核验结果](<${path.join(dir, 'auto-review.json').replaceAll('\\', '/')}>)`,
  `- [匿名样本](<${path.join(dir, 'blind-review.json').replaceAll('\\', '/')}>)`,
  '',
  `完整性：配置未变=${result.configurationFilesUnchanged}，冻结来源未变=${result.frozenSourceFilesUnchanged}，运行源码未变=${result.codeFilesUnchanged}。`,
];
const file = path.resolve('docs/context-compaction-real-replay-2026-11-22.md');
fs.writeFileSync(file, lines.join('\n') + '\n');
console.log(JSON.stringify({ file, reduction, v2reduction, rows }, null, 2));