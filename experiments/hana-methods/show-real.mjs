import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const root = path.resolve(import.meta.dirname, '../..');
const runDir = path.resolve(process.argv[2]);
const result = JSON.parse(fs.readFileSync(path.join(runDir, 'results.json'), 'utf8'));
const caseFile = path.join(root, 'artifacts/hana-methods-real-scenes/cases.json');
const data = JSON.parse(fs.readFileSync(caseFile, 'utf8'));
if (!result.completed || result.rows.length !== data.cases.length * 2) throw new Error('真实场景尚未完整回放');
if (createHash('sha256').update(fs.readFileSync(caseFile)).digest('hex') !== result.fingerprints.cases) throw new Error('输入场景已变化');
const printable = text => String(text || '').replaceAll('<SPLIT>', '\n\n');
const quote = text => printable(text).split('\n').map(line => '> ' + line).join('\n');
const pairsEqual = data.cases.every(item => {
  const a = result.rows.find(row => row.caseId === item.id && row.variant === 'A');
  const b = result.rows.find(row => row.caseId === item.id && row.variant === 'B');
  return a.requests[0]?.baselineInputSha256 === b.requests[0]?.baselineInputSha256;
});
const lines = ['# 真实群聊场景：现有版本与方法模板的实际输入输出', '',
  '从当前已授权群聊的实际消息中选出6个场景，成员名、微信标识和直接联系方式做了脱敏。5个使用原消息，1个在真实购物讨论后增加模拟追问。先固定输入，再生成两版输出，全部6例保留。', '',
  '**A是当前版本重新生成的回答，B是相同配置加候选模板重新生成的回答；这里没有拿历史旧回复冒充A。** 两组都使用 `' + result.model.model + '`、当前已保存人设、`' + result.controls.promptStrategy + '`；每组每场景1次，本轮共' + result.totalModelCalls + '次真实模型请求。', '',
  '只回放下面展示的最近文字上下文，没有附加人物卡、完整长期记忆或真实工具。不发送微信、不改变群内状态。历史时钟随原消息；输入中的旧助手发言保留为历史材料，不作为正确答案。此处仅将分气泡标记显示成换行，其余输出保留原文。', ''];
for (const [index, item] of data.cases.entries()) {
  lines.push('## ' + (index + 1) + '. ' + item.title, '', '来源：' + item.groupAlias + '；' + item.sourceKind + '。', '', '**给两版的同一段前文**', '');
  for (const row of item.history) lines.push(quote((row.direction === 'outgoing' ? '助手' : row.senderName) + '：' + row.text));
  lines.push('', '**本轮输入**', '', quote(item.speaker.name + '：' + item.text), '');
  for (const variant of ['A', 'B']) {
    const row = result.rows.find(row => row.caseId === item.id && row.variant === variant);
    lines.push('**' + (variant === 'A' ? 'A · 当前版本' : 'B · 增加方法模板') + '**', '',
      row.error ? '运行错误：`' + row.error.code + '` ' + row.error.message : quote(row.text), '',
      '本次耗时：' + (row.elapsedMs / 1000).toFixed(2) + '秒。', '');
  }
}
lines.push('## 复核信息', '',
  '- 6对首个请求在去掉B模板后输入完全一致：' + pairsEqual + '。',
  '- 当前配置与被读取的全局人设文件未变：' + result.configFilesUnchanged + '。',
  '- 本轮读取的源码未变：' + result.sourceFilesUnchanged + '。',
  '- 真实微信消息：0；实际外部工具操作：0。',
  '- [候选模板](<' + path.join(root, 'experiments/hana-methods/template.md').replaceAll('\\', '/') + '>)',
  '- [脱敏输入](<' + caseFile.replaceAll('\\', '/') + '>) / [实际输出原始记录](<' + path.join(runDir, 'results.json').replaceAll('\\', '/') + '>)', '',
  '这是小规模真实片段回放，可直接观察是否接住话题、是否乱猜、是否读对人物和数量。它没有复刻当时完整的人物记忆和所有生产工具，不能当作线上成功率或稳定优劣证明。', '');
const report = path.join(root, 'docs/hana-real-group-ab-2026-11-21.md');
fs.writeFileSync(report, lines.join('\n'));
console.log(report);
