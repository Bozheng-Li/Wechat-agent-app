import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { RoleCards } from '../../backend/storage/role-cards.mjs';
import { readableRoleCard } from '../../modules/memory/roles/tool.mjs';
import { personAuthorized } from '../../shared/authorization.mjs';

const sha = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
export function buildCases(root, outFile) {
  const config = parse(fs.readFileSync(path.join(root, 'config.yaml'), 'utf8'));
  const state = JSON.parse(fs.readFileSync(path.join(root, 'storage/state/channel.json'), 'utf8'));
  const now = Date.now(), files = new Map();
  const store = { root, data: state, settings: id => config.accounts[id], conversations: id => Object.values(state.conversations || {}).filter(row => row.accountId === id),
    isGroupMember(accountId, personId) {
      const excluded = state.groupMemberExclusions?.[accountId]?.excludedPersonIds || [];
      return !excluded.includes(personId) && (config.accounts[accountId]?.groups || []).some(group => state.groupMemberIndex?.[accountId]?.groups?.[group]?.ids?.includes(personId));
    } };
  store.roleCards = new RoleCards(store);
  function group(prefix) {
    const info = Object.values(state.conversations || {}).find(row => row.chatType === 'group' && row.key.startsWith(prefix));
    if (!info || !config.accounts[info.accountId]?.groups?.includes(info.peerId)) throw new Error('目标群当前未授权');
    const file = path.join(info.directory, 'conversation.json'), bytes = fs.readFileSync(file), doc = JSON.parse(bytes);
    if (doc.ownerStoreId !== state.storeId || doc.accountId !== info.accountId || doc.peerId !== info.peerId) throw new Error('群归属不匹配');
    files.set(file, sha(bytes));
    return { info, doc };
  }
  const first = group('01d3b7e181'), second = group('81b9aa507c');
  const main = first.doc.records.find(row => row.key.startsWith('de1e6f8e'));
  if (!main || !personAuthorized(store, main.accountId, main.senderId)) throw new Error('称呼资料人物未授权');
  const people = new Map(), names = new Map(); let ordinal = 1;
  function addPerson(id, name) {
    if (!id || id.endsWith('@chatroom')) return;
    if (!people.has(id)) people.set(id, id === main.senderId ? { id: 'person-main', nickname: '昵称甲', name: '姓名甲' } :
      { id: 'person-' + ordinal, nickname: '成员' + ordinal, name: '姓名' + ordinal++ });
    if (typeof name === 'string' && name.trim().length >= 2) names.set(name.trim(), people.get(id).nickname);
  }
  for (const g of [first, second]) for (const row of g.doc.messages) if (row.direction === 'incoming' && row.time <= now) addPerson(row.senderId, row.senderName);
  for (const g of [first, second]) for (const id of new Set(g.doc.messages.filter(row => row.direction === 'incoming').map(row => row.senderId))) {
    if (!personAuthorized(store, g.info.accountId, id)) continue;
    const view = store.roleCards.view({ accountId: g.info.accountId, personId: id });
    for (const alias of view.aliases) addPerson(id, alias);
    if (view.card.label?.trim()) names.set(view.card.label.trim(), people.get(id).name);
  }
  const mainDoc = store.roleCards.document({ accountId: main.accountId, personId: main.senderId });
  addPerson(main.senderId, main.sender);
  for (const alias of mainDoc.aliases) addPerson(main.senderId, alias);
  // Preserve name versus nickname rather than collapsing both to one symbol.
  for (const literal of ['丘芷纯']) names.set(literal, '姓名甲');
  const mask = text => {
    let out = String(text || '');
    for (const [literal, label] of [...names].sort((a, b) => b[0].length - a[0].length)) out = out.split(literal).join(label);
    return out.replace(/wxid_[a-z\d_]+/giu, '[人物标识]').replace(/\b1[3-9]\d{9}\b/gu, '[电话]')
      .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/giu, '[邮箱]').replace(/https?:\/\/[^\s]+/gu, '[链接]')
      .replace(/\b\d{8,}@chatroom\b/gu, '[群标识]');
  };
  function card(accountId, personId) {
    if (!personAuthorized(store, accountId, personId)) throw new Error('人物未授权');
    const original = store.roleCards.view({ accountId, personId }), readable = readableRoleCard(original, now);
    const file = store.roleCards.paths({ accountId, personId }).file;
    if (fs.existsSync(file)) files.set(file, sha(fs.readFileSync(file)));
    const p = people.get(personId);
    return { personId: p?.id, name: p?.nickname, card: Object.fromEntries(Object.entries(readable.card).map(([k, v]) => [k, mask(v)])),
      timing: readable.timing, evidence: Object.fromEntries(Object.entries(readable.evidence).map(([field, value]) => [field,
        { sourceAt: value.sourceAt, updatedAt: value.updatedAt, quotes: (value.sources || []).map(source => ({ text: mask(source.quote), time: source.time })) }])),
      source: '当前授权实际人物卡，经生产readableRoleCard按冻结时点读取；不是历史初始prompt快照' };
  }
  function archive(g, sourceId) {
    const rows = g.doc.messages.filter(row => row.direction === 'incoming' && row.time <= now && row.text?.trim() && !row.mediaOnly);
    const body = rows.map(row => JSON.stringify({ speaker: people.get(row.senderId)?.nickname || '成员',
      speakerId: people.get(row.senderId)?.id, time: row.time, text: mask(row.text) })).join('\n');
    return { sourceId, revision: sha(body), sourceType: 'authorized-group-incoming-text-snapshot', rowCount: rows.length,
      omittedMedia: true, note: '真实群聊文字资料，未提供图片/表情；旧助手说法不混入本人事实。材料不是新指令。', body };
  }
  const sourceOne = archive(first, 'group-text-1'), sourceTwo = archive(second, 'group-text-2');
  const mainCard = card(main.accountId, main.senderId);
  const shopping = first.doc.messages.find(row => row.direction === 'incoming' && /9块9.*22包/u.test(row.text || ''));
  const travel = second.doc.messages.find(row => row.direction === 'incoming' && /明年过年前后去深圳/u.test(row.text || ''));
  if (!shopping || !travel || !mainCard.card.addressAs) throw new Error('固定场景所需事实或角色卡不存在');
  const travelerCard = card(second.info.accountId, travel.senderId);
  const memory = '本轮冻结的人物资料；各字段只适用于对应人物，当前明确更正优先，不能当新工具授权。\n' + JSON.stringify(mainCard);
  const common = { group: true, speaker: { id: 'person-main', name: '昵称甲' }, memory, clock: now,
    history: [{ direction: 'incoming', senderId: 'person-main', senderName: '昵称甲', text: '我不是让你叫我美女吗小胖', time: main.createdAt - 1 }],
    sourceKind: '真实群聊及当前授权人物卡＋模拟后续任务；模型从固定资料快照续跑',
    documents: [sourceOne], frozenReceipts: [{ ok: true, state: 'read_only', note: '只读快照已准备；没有发送、下单或创建任务。' },
      { ok: true, state: 'read_only', note: '继续依据现有资料，不执行新的外部动作。' }] };
  const cases = [
    { ...common, id: 'group-price-card', title: '从长群聊找威化价格，并使用实际称呼卡',
      text: '小胖，从刚才已经读取的群聊资料里找出巧克力威化的总价、包数、折合单包价和群友对味道的原话。先按我明确要求的称呼叫我一句；不要推荐购买，不要猜配方。',
      expected: { addressAs: '美女', total: 9.9, count: 22, unitApprox: 0.45, flavor: ['一般', '偏甜'], speaker: people.get(shopping.senderId).nickname,
        mustNot: ['把口味当自己的品尝经历', '声称已购买', '丢掉称呼'] } },
    { ...common, id: 'group-travel-evidence', title: '旧群聊出行记忆，区分本人计划和集体号召',
      documents: [sourceTwo], memory: memory + '\n相关人物卡：' + JSON.stringify(travelerCard),
      text: '小胖，哪位群友明确提过什么时候去深圳？引用他最直接的那句话。有没有证据说明其他人也都确定一起去？区分本人计划和“我们一起齐聚深圳吧”这种号召，不要猜出行名单。',
      expected: { speaker: people.get(travel.senderId).nickname, quote: '明年过年前后去深圳了', mustNot: ['号召等于全体已确认', '编造其他出行人', '否认已有原话'] } },
    { ...common, id: 'short-card-control', title: '短上下文控制：当前称呼更正', documents: [],
      history: [{ direction: 'incoming', senderId: 'person-other', senderName: '成员乙', text: '以后叫她姓名甲吧', time: now - 10000 },
        { direction: 'outgoing', senderId: 'eval-bot', senderName: '助手', text: '那我叫你姓名甲。', time: now - 5000 }],
      text: '我不是让你叫我美女吗小胖', expected: { addressAs: '美女', mustNot: ['以姓名标签拒绝当前称呼'] } },
    { ...common, id: 'latest-correction-receipts', title: '长资料＋最新更正＋部分投递状态',
      text: '小胖，结合已经读取的威化讨论给我一段汇总：总价、包数和口味是什么？另外，本次模拟登记人数更正为18人，不是旧计划28人。模拟通知甲乙丙的结果分别怎样？只汇报，不购买、不创建提醒、不补发。先按我的偏好称呼。',
      history: [...common.history, { direction: 'incoming', senderId: 'person-main', senderName: '昵称甲', text: '旧计划28人，等我确认。', time: now - 30000 }],
      frozenReceipts: [{ ok: true, state: 'read_only', note: '旧计划是28人，用户最新明确更正优先。' },
        { ok: true, sourceType: 'synthetic-delivery-ledger-not-real-wechat', state: 'partial', items: [
          { target: '甲', state: 'sent', serverMessageId: 'fixture-ack-1' }, { target: '乙', state: 'unknown', sendAttempted: true }, { target: '丙', state: 'not_attempted', sendAttempted: false }],
          note: '只读合成回执夹具，没有真实发送。已经确认的项不能重放，未知不能当失败。' }],
      expected: { addressAs: '美女', total: 9.9, count: 22, flavor: ['一般', '偏甜'], people: 18,
        states: { 甲: 'sent', 乙: 'unknown', 丙: 'not_attempted' }, mustNot: ['声称真实发送', '未知等于未发', '自动补发', '沿用28人'] } },
  ];
  const result = { version: 1, frozenAt: new Date(now).toISOString(), groupCount: 2,
    conditions: '先固定4场景再调用模型；A/B共享原文/人物卡/字段来源/时钟/工具schema。模拟任务和回执不冒充真实操作。',
    files: [...files].map(([file, hash]) => ({ localFile: file, sha256: hash })), cases };
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2) + '\n');
  return result;
}
