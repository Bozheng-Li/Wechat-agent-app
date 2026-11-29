import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parse } from 'yaml';

const root = path.resolve(process.argv[2]);
const outDir = path.resolve(process.argv[3]);
fs.mkdirSync(outDir, { recursive: true });
const config = parse(fs.readFileSync(path.join(root, 'config.yaml'), 'utf8'));
const state = JSON.parse(fs.readFileSync(path.join(root, 'storage/state/channel.json'), 'utf8'));
const authorized = new Set(Object.entries(config.accounts || {}).flatMap(([id, item]) => (item.groups || []).map(group => id + '|' + (typeof group === 'string' ? group : group.id || group.peerId))));
const archived = Object.values(state.conversations || {}).filter(item => item.chatType === 'group' && authorized.has(item.accountId + '|' + item.peerId));
const candidates = [];
for (const [groupIndex, info] of archived.entries()) {
  const file = path.join(info.directory, 'conversation.json');
  const bytes = fs.readFileSync(file), doc = JSON.parse(bytes);
  if (doc.accountId !== info.accountId || doc.peerId !== info.peerId || doc.ownerStoreId !== state.storeId) throw new Error('会话归属不匹配');
  const identities = new Map();
  const aliases = new Map();
  for (const row of [...doc.messages, ...doc.records.map(r => ({ senderId: r.senderId, senderName: r.sender }))]) {
    if (!row.senderId) continue;
    if (!identities.has(row.senderId)) identities.set(row.senderId, row.senderId === info.accountId ? '助手' : '成员' + String.fromCharCode(65 + identities.size));
    if (row.senderName?.trim() && row.senderName.trim().length >= 2) aliases.set(row.senderName.trim(), identities.get(row.senderId));
  }
  const mask = text => {
    let out = String(text || '');
    for (const [name, alias] of [...aliases].sort((a, b) => b[0].length - a[0].length)) if (alias !== '助手') out = out.split(name).join(alias);
    return out.replace(/wxid_[a-z\d_]+/giu, '[微信标识]').replace(/\b1[3-9]\d{9}\b/gu, '[电话]')
      .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/giu, '[邮箱]').replace(/https?:\/\/[^\s]+/gu, '[链接]')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, '');
  };
  const eligible = doc.records.filter(row => row.state === 'sent' && row.question?.trim().length >= 5 && row.question.length <= 400 &&
    !/画(?:一|个|张)|生图|生成.{0,4}图|朋友圈|点赞|定时|提醒|\/agent|查.{0,5}天气|发.{0,4}(?:图片|表情)|版本不支持/u.test(row.question));
  const picked = [...new Map([...eligible.slice(-8), ...eligible.filter(row => /弄反|理解错|重复|复述|谁|意思|总结|怎么|建议|为什么/u.test(row.question)).slice(-8)].map(row => [row.key, row])).values()];
  for (const row of picked) {
    const at = doc.messages.findIndex(message => message.key === row.key || message.messageId === row.messageId ||
      message.direction === 'incoming' && message.senderId === row.senderId && message.text === row.question && Math.abs(message.time - row.createdAt) < 5000);
    const before = at >= 0 ? doc.messages.slice(0, at) : doc.messages.filter(message => message.time < row.createdAt);
    const history = before.filter(message => message.text?.trim() && !message.mediaOnly && row.createdAt - message.time <= 3 * 60 * 60 * 1000).slice(-12)
      .map(message => ({ direction: message.direction, senderId: message.direction === 'outgoing' ? 'eval-bot' : 'g' + groupIndex + '-' + identities.get(message.senderId),
        senderName: identities.get(message.senderId) || '成员', text: mask(message.text), time: message.time }));
    candidates.push({ id: 'real-g' + (groupIndex + 1) + '-' + row.key.slice(0, 8), groupAlias: '群聊' + (groupIndex + 1),
      sourceKind: '原消息及此前上下文脱敏回放', sourceMessageHash: createHash('sha256').update(row.key).digest('hex'),
      sourceFileHash: createHash('sha256').update(bytes).digest('hex'), sourceAt: row.createdAt,
      text: mask(row.question), speaker: { id: 'g' + groupIndex + '-' + identities.get(row.senderId), name: identities.get(row.senderId) || '成员' }, history, group: true });
  }
}
fs.writeFileSync(path.join(outDir, 'real-candidates.json'), JSON.stringify({ version: 1,
  note: '来源为当前已授权群聊；仅替换成员显示名和直接联系方式，保留内容语义。不包含真实群号、微信号或对照目标的历史回答。', candidates }, null, 2) + '\n');
console.log(JSON.stringify({ groups: archived.length, candidates: candidates.length, file: path.join(outDir, 'real-candidates.json') }));
