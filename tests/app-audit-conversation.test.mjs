import test from 'node:test';
import assert from 'node:assert/strict';
import { receiveMessage } from '../modules/conversation/incoming.mjs';
import { processReply } from '../modules/conversation/reply.mjs';
import { WechatChannel } from '../modules/conversation/channel.mjs';
import { AgentWorkbench } from '../modules/workbench/service.mjs';
import { scopeKey } from '../modules/workbench/store.mjs';
import { recordVersion } from '../modules/workbench/helpers.mjs';
import { RemoteService } from '../modules/remote/service.mjs';
import { OwnerCleanup } from '../modules/cleanup/service.mjs';
import { TaskScheduler } from '../modules/tasks/scheduler.mjs';
import { ChannelError, emptyPersona, emptyNaturalSettings, emptyNaturalState, messageText } from '../shared/contracts.mjs';
import { UNAVAILABLE_MESSAGE_REPLY } from '../shared/message-content.mjs';

// Production control flow with synthetic in-memory persistence/providers only.
// Import source directly: this suite needs neither a build nor private data/services.
const accountId = 'synthetic_bot';
const room = 'synthetic_room@chatroom';
const peer = 'synthetic_person';
const stamp = Date.parse('2026-11-21T06:00:00Z');
function fixture({ schedules = true, remoteEnabled = false, adminIds = [], mediaEnabled = true,
  enabledAssets = 0, generationEnabled = true, generationCredential = true } = {}) {
  const settings = { enabled: true, schedules, groups: [room], privatePeers: [peer], prompt: '' };
  const config = { mode: 'default', remoteEnabled, adminIds, allowChatTasks: false, memoryMode: 'on-demand',
    natural: emptyNaturalSettings(), intervalMode: 'fixed', fixedMessages: 10, minMessages: 10, maxMessages: 10 };
  const records = [], sent = [], models = [], reads = [], views = new Map();
  const naturalState = emptyNaturalState();
  const memoryDoc = { generation: 1, revision: 0, entries: [] };
  for (const [chatType, peerId] of [['group', room], ['private', peer]])
    views.set(scopeKey({ accountId, chatType, peerId }), { records: [] });
  const store = {
    data: { seen: {}, records, storeId: 'synthetic-store' }, views,
    config: { section: () => ({ globalAdminIds: [] }), assertCurrent() {} },
    settings: () => settings,
    conversationSettings: () => structuredClone(config),
    conversationPersona: () => emptyPersona(),
    modelConfig: () => ({ vision: false }),
    history: () => [],
    naturalState: () => naturalState,
    conversations: () => [{ accountId, chatType: 'group', peerId: room, authorized: settings.groups.includes(room), name: '合成群' },
      { accountId, chatType: 'private', peerId: peer, authorized: settings.privatePeers.includes(peer), name: '合成人' }],
    remember(key, at, record) { this.data.seen[key] = at; if (record) this.add(record); },
    add(record) { records.push(record); views.get(scopeKey(record)).records.push(record); },
    update(record, fields) { Object.assign(record, fields, { updatedAt: stamp }); },
    forgetSession() {}, saveSession() {},
  };
  const channel = {
    store, closed: false, fault: null, queue: [], pauses: new Map(), now: () => stamp, timeoutMs: 10000,
    transport: { status: () => ({ online: true, account: { id: accountId } }),
      send: async payload => { sent.push(structuredClone(payload)); return { delivery: 'server-ack', serverMessageIds: ['synthetic-ack-' + sent.length] }; } },
    runner: { run: async input => {
      models.push(input);
      return { text: input.mode === 'remote-intent' ? '{"queries":[{"action":"computer"}]}' :
        input.naturalDecision ? '{"action":"reply","text":"合成普通回复"}' : '合成普通回复' };
    } },
    natural: { after() {}, gate: () => null },
    memory: { snapshot: () => structuredClone(memoryDoc), load: () => structuredClone(memoryDoc), enrich: async () => {} },
    longMemory: { capture() {}, adminNotes: () => '' },
    imageMemory: { errors: new Map(), list: () => ({ settings: { enabled: false }, storedCount: 0, total: 0 }),
      load: () => ({ settings: { enabled: false } }) },
    library: { list: () => ({ settings: { enabled: mediaEnabled, minGapMessages: 0 }, counts: { enabled: enabledAssets } }),
      replyStickerCandidates: () => ({ eligibleCount: 0, candidates: [], relevantCount: 0 }), search: () => [] },
    imageGeneration: { status: () => ({ enabled: generationEnabled, credentialConfigured: generationCredential }) },
    moments: { likeRecentAvailable: () => false, available: () => false },
    fail(error) { throw error; },
    pushDirect(item) { this.queue.push(item); },
    drain() {},
    assertAllowed(item) { return WechatChannel.prototype.assertAllowed.call(this, item); },
    submitScheduled(task, signal) { return WechatChannel.prototype.submitScheduled.call(this, task, signal); },
  };
  channel.remote = new RemoteService(channel, { computer: async () => { reads.push('computer'); return { observedAt: stamp,
    cpuPercent: 1, memory: { total: 1073741824, free: 536870912 }, uptimeSeconds: 1, hostPid: 1, hostUptimeSeconds: 1, diskStatus: 'unavailable', disks: [] }; } });
  channel.context = item => WechatChannel.prototype.context.call(channel, item);
  let serial = 0;
  function receive(text, extra = {}) {
    const message = { id: 'synthetic-' + ++serial, direction: 'incoming', chatType: 'group', peerId: room,
      sender: { id: peer, nickname: '合成人' }, time: stamp / 1000, message: [{ type: 'text', data: { text } }], ...extra };
    const parsed = messageText(message, { id: accountId }, { mode: config.mode, persona: emptyPersona() });
    receiveMessage(channel, message, accountId);
    return parsed;
  }
  async function drain() { while (channel.queue.length) await processReply(channel, channel.queue.shift()); }
  return { channel, store, config, settings, records, sent, models, reads, receive, drain };
}
function workbench(f) {
  let diskData = { version: 1, revision: 0, accountId, recovery: [], summaries: [] };
  const w = Object.create(AgentWorkbench.prototype);
  Object.assign(w, { channel: f.channel, store: f.store, runner: f.channel.runner, now: () => stamp,
    recoverySends: new Map(), disk: { load: () => structuredClone(diskData), save(data) {
      diskData = structuredClone({ ...data, revision: diskData.revision + 1 });
    } } });
  return w;
}
async function prepareRecovery(f, w) {
  const original = { key: 'synthetic-failed', accountId, chatType: 'group', peerId: room,
    state: 'failed', replyDraft: '合成待恢复正文', createdAt: stamp - 1000, updatedAt: stamp - 1000 };
  f.store.add(original);
  return w.prepare({ accountId, chatType: 'group', peerId: room, recordKey: original.key,
    revision: recordVersion(original), mode: 'retry' }, new AbortController().signal);
}

for (const remote of [{}, { remoteEnabled: true, adminIds: ['synthetic_someone_else'] }])
  test(`unaddressed group status questions stay silent when remote access is ${remote.remoteEnabled ? 'not granted' : 'disabled'}`, async () => {
    const f = fixture(remote);
    for (const text of ['看看电脑现在的状态', '任务还在运行吗']) {
      assert.match(f.receive(text).reason, /未 @/);
      await f.drain();
    }
    assert.equal(f.sent.length, 0); assert.equal(f.channel.queue.length, 0);
    assert.deepEqual(f.models, []); assert.deepEqual(f.reads, []);
    assert(f.records.every(record => record.state === 'skipped' && !record.remoteQuery));
  });

test('authorized administrator natural group query retains no-mention routing and deduplication', async () => {
  const f = fixture({ remoteEnabled: true, adminIds: [peer] });
  f.receive('看看电脑现在的状态', { id: 'same-remote-query' }); await f.drain();
  f.receive('看看电脑现在的状态', { id: 'same-remote-query' }); await f.drain();
  assert.equal(f.sent.length, 1); assert.match(f.sent[0].message[0].data.text, /电脑状态/);
  assert.deepEqual(f.models.map(input => input.mode), ['remote-intent']); assert.deepEqual(f.reads, ['computer']);
});

test('explicit command, native mention and private remote requests retain permission explanations', async () => {
  const f = fixture();
  f.receive('/pc status');
  f.receive('看看电脑现在的状态', { message: [{ type: 'at', data: { qq: accountId } }, { type: 'text', data: { text: '看看电脑现在的状态' } }] });
  f.receive('看看电脑现在的状态', { chatType: 'private', peerId: peer });
  await f.drain();
  assert.equal(f.sent.length, 3);
  assert(f.sent.every(payload => payload.message[0].data.text.includes('此会话尚未开启远程查询')));
  assert.deepEqual(f.models, []); assert.deepEqual(f.reads, []);
});

test('unreadable input keeps fixed private/native-mention notices and never replays old input', async () => {
  const body = '无法显示此消息，你目前使用的微信版本暂时不支持此类型的信息。';
  const f = fixture();
  f.receive(body); await f.drain(); assert.equal(f.sent.length, 0);
  f.receive(body, { chatType: 'private', peerId: peer }); await f.drain();
  assert.equal(f.sent.length, 1); assert.equal(f.sent[0].message[0].data.text, UNAVAILABLE_MESSAGE_REPLY);
  f.receive(body, { message: [{ type: 'at', data: { qq: accountId } }, { type: 'text', data: { text: body } }] }); await f.drain();
  assert.equal(f.sent.length, 2); assert.equal(f.sent[1].message[0].data.text, UNAVAILABLE_MESSAGE_REPLY);
  f.receive(body, { chatType: 'private', peerId: peer, time: stamp / 1000 - 601 }); await f.drain();
  assert.equal(f.sent.length, 2); assert.deepEqual(f.models, []);
});

test('manual recovery sends with schedules off and remains idempotent after an ACK', async () => {
  const f = fixture({ schedules: false }), w = workbench(f), draft = await prepareRecovery(f, w);
  const input = { accountId, draftId: draft.id, confirmSend: true }, signal = new AbortController().signal;
  const sending = w.sendDraft(input, signal); await f.drain(); const result = await sending;
  assert.equal(result.state, 'sent'); assert.equal(f.sent.length, 1);
  assert.equal(w.disk.load(accountId).recovery[0].state, 'sent');
  assert.equal((await w.sendDraft(input, signal)).repeated, true); assert.equal(f.sent.length, 1);
});

for (const revoke of ['replies', 'conversation'])
  test(`manual recovery still refuses revoked ${revoke}`, async () => {
    const f = fixture({ schedules: false }), w = workbench(f), draft = await prepareRecovery(f, w);
    if (revoke === 'replies') f.settings.enabled = false;
    else f.settings.groups = [];
    await assert.rejects(w.sendDraft({ accountId, draftId: draft.id, confirmSend: true }, new AbortController().signal),
      { code: revoke === 'replies' ? 'AUTH_CHANGED' : 'CONVERSATION_NOT_AUTHORIZED' });
    assert.equal(f.sent.length, 0); assert.equal(w.disk.load(accountId).recovery[0].state, 'draft');
  });

test('queued recovery rechecks automatic-reply permission before sending', async () => {
  const f = fixture({ schedules: false }), w = workbench(f), draft = await prepareRecovery(f, w);
  const sending = w.sendDraft({ accountId, draftId: draft.id, confirmSend: true }, new AbortController().signal);
  f.settings.enabled = false; await f.drain(); const result = await sending;
  assert.equal(result.state, 'cancelled'); assert.equal(f.sent.length, 0);
});

test('ordinary scheduled messages still obey schedules rather than the automatic-reply switch', async () => {
  const f = fixture({ schedules: false });
  const task = { accountId, chatType: 'group', peerId: room, senderId: accountId, senderName: '合成管理员',
    recordKey: 'synthetic-schedule-off', id: 'schedule-off', kind: 'message', content: '合成正文' };
  let sending = f.channel.submitScheduled(task, new AbortController().signal);
  await f.drain(); assert.equal((await sending).state, 'cancelled'); assert.equal(f.sent.length, 0);
  f.settings.enabled = false; f.settings.schedules = true;
  sending = f.channel.submitScheduled({ ...task, recordKey: 'synthetic-schedule-on', id: 'schedule-on' }, new AbortController().signal);
  await f.drain(); assert.equal((await sending).state, 'sent'); assert.equal(f.sent.length, 1);
});

test('scheduler retries explicit rejection after backoff and never repeats an ACKed one-off', async () => {
  const f = fixture(); let current = stamp;
  const scheduler = Object.create(TaskScheduler.prototype);
  Object.assign(scheduler, { store: f.store, channel: f.channel, now: () => current, retryMs: 60000,
    data: { tasks: [], runs: [] }, save() {} });
  f.channel.scheduler = scheduler;
  let attempts = 0;
  f.channel.transport.send = async payload => {
    if (++attempts === 1) throw new ChannelError('SEND_REJECTED', 'synthetic explicit rejection', { delivery: 'rejected' });
    f.sent.push(payload); return { delivery: 'server-ack', serverMessageIds: ['synthetic-retry-ack'] };
  };
  const task = scheduler.create({ kind: 'message', content: '合成重试正文', schedule: { kind: 'once', at: stamp + 1000 } },
    { accountId, chatType: 'group', peerId: room, source: 'owner' });
  current += 1000;
  let ticking = scheduler.tick(); await f.drain(); await ticking;
  const savedTask = scheduler.data.tasks.find(row => row.id === task.id);
  assert.equal(savedTask.state, 'pending'); assert.equal(savedTask.retryAt, current + 60000);
  assert.equal(savedTask.retryText, '合成重试正文'); await scheduler.tick(); assert.equal(attempts, 1);
  current += 60000;
  ticking = scheduler.tick(); await f.drain(); await ticking;
  assert.equal(savedTask.state, 'completed'); assert.deepEqual(scheduler.data.runs[1].acknowledgedMessageIds, ['synthetic-retry-ack']);
  await scheduler.tick(); assert.equal(attempts, 2); assert.equal(f.sent.length, 1);
});

test('cancellation racing a successful network ACK retains sent evidence', async () => {
  const f = fixture(), controller = new AbortController();
  f.channel.transport.send = async payload => {
    f.sent.push(payload); controller.abort(new ChannelError('CANCELLED', 'synthetic cancellation after wire write'));
    return { delivery: 'server-ack', serverMessageIds: ['synthetic-raced-ack'] };
  };
  const sending = f.channel.submitScheduled({ accountId, chatType: 'group', peerId: room, senderId: accountId,
    senderName: '合成管理员', recordKey: 'synthetic-raced-send', id: 'raced', kind: 'message', content: '合成正文' }, controller.signal);
  await f.drain(); const record = await sending;
  assert.equal(record.state, 'sent'); assert.deepEqual(record.acknowledgedMessageIds, ['synthetic-raced-ack']);
  assert.equal(f.sent.length, 1); assert.equal(record.deliveryParts[0].state, 'acknowledged');
});

test('partial ACK recovery sends only the explicitly unsent bubble', async () => {
  const f = fixture(); let calls = 0;
  f.channel.transport.send = async payload => {
    calls++; f.sent.push(structuredClone(payload));
    if (calls === 2) throw new ChannelError('SEND_REJECTED', 'synthetic second bubble rejection', { delivery: 'not-sent' });
    return { delivery: 'server-ack', serverMessageIds: ['synthetic-bubble-ack-' + calls] };
  };
  let sending = f.channel.submitScheduled({ accountId, chatType: 'group', peerId: room, senderId: accountId,
    senderName: '合成管理员', recordKey: 'synthetic-partial', id: 'partial', kind: 'message', content: '第一条<SPLIT>第二条' }, new AbortController().signal);
  await f.drain(); const original = await sending;
  assert.equal(original.state, 'partial'); assert.deepEqual(original.deliveryParts.map(part => part.state), ['acknowledged', 'not-sent']);
  const w = workbench(f), signal = new AbortController().signal;
  const draft = await w.prepare({ accountId, chatType: 'group', peerId: room, recordKey: original.key,
    revision: recordVersion(original), mode: 'text' }, signal);
  assert.equal(draft.text, '第二条'); assert.deepEqual(draft.partIndexes, [1]);
  sending = w.sendDraft({ accountId, draftId: draft.id, confirmSend: true }, signal);
  await f.drain(); assert.equal((await sending).state, 'sent'); assert.equal(calls, 3);
  assert.equal(f.sent[2].message[0].data.text, '第二条');
});

test('generic record cleanup restores mutated payloads after a failed save and retries the same confirmation', () => {
  const row = { accountId, postId: 'synthetic-post', commentId: 'synthetic-comment', origin: 'friend', historyDeleted: false,
    text: '合成回复正文', commentText: '合成评论正文', author: '合成作者', postText: '合成动态正文', postNickname: '合成昵称',
    imageContext: '合成图片描述', ourComment: { text: '合成已发回复' }, incomingReply: { text: '合成收到回复' }, error: '合成旧错误' };
  const before = structuredClone(row);
  let saves = 0, persisted = structuredClone(row);
  const automation = { data: { replies: { synthetic: row } }, save() {
    if (++saves === 1) throw new ChannelError('STATE_WRITE_FAILED', '合成持久化失败');
    persisted = structuredClone(row);
  } };
  const cleanup = new OwnerCleanup({ momentsAutomation: automation });
  const confirmation = cleanup.preview(accountId, { kind: 'moments.replies' });
  assert.throws(() => cleanup.remove(accountId, confirmation), { code: 'STATE_WRITE_FAILED' });
  assert.deepEqual(row, before); assert.deepEqual(persisted, before);
  assert.equal(cleanup.preview(accountId, { kind: 'moments.replies' }).count, 1);
  assert.equal(cleanup.remove(accountId, confirmation).deleted, 1);
  assert.equal(saves, 2); assert.equal(row.historyDeleted, true); assert.equal(row.text, undefined);
  assert.equal(persisted.historyDeleted, true); assert.equal(persisted.incomingReply.text, '');
});

for (const flags of ['absent', 'existing'])
  test(`task-history cleanup rolls back failed saves and can retry the same confirmation (${flags} flags)`, () => {
    const task = { id: 'synthetic-task', accountId, state: 'completed', revision: 1, runId: 'synthetic-run',
      lastState: 'sent', createdAt: stamp - 2000, updatedAt: stamp - 1000,
      ...(flags === 'existing' ? { historyClearedVersion: 'previous-history-version' } : {}) };
    const run = { id: 'synthetic-run', taskId: task.id, state: 'sent', finishedAt: stamp - 1000,
      acknowledgedMessageIds: ['synthetic-previous-ack'], ...(flags === 'existing' ? { historyDeleted: false } : {}) };
    const before = structuredClone({ tasks: [task], runs: [run] });
    let persisted = structuredClone(before), saves = 0;
    const manager = { data: { tasks: [task], runs: [run] }, save() {
      if (++saves === 1) throw new ChannelError('STATE_WRITE_FAILED', 'injected synthetic disk failure');
      persisted = structuredClone(this.data);
    } };
    const cleanup = new OwnerCleanup({}, manager), preview = cleanup.preview(accountId, { kind: 'tasks.history' });
    assert.equal(preview.count, 1);
    assert.throws(() => cleanup.remove(accountId, { token: preview.token }), { code: 'STATE_WRITE_FAILED' });
    assert.deepEqual(manager.data, before); assert.deepEqual(persisted, before);
    assert.equal(manager.data.tasks[0], task); assert.equal(manager.data.runs[0], run);
    assert.equal(cleanup.preview(accountId, { kind: 'tasks.history' }).count, 1);
    assert.equal(cleanup.remove(accountId, { token: preview.token }).deleted, 1);
    assert.equal(persisted.runs[0].historyDeleted, true); assert.deepEqual(run.acknowledgedMessageIds, ['synthetic-previous-ack']);
    assert.equal(cleanup.remove(accountId, { token: preview.token }).deleted, 1); assert.equal(saves, 2);
  });

for (const options of [
  { enabledAssets: 0, expected: true },
  { enabledAssets: 1, expected: true },
  { enabledAssets: 0, mediaEnabled: false, expected: false },
  { enabledAssets: 0, generationEnabled: false, expected: false },
  { enabledAssets: 0, generationCredential: false, expected: false },
]) test(`chat image-generation registration respects independent settings ${JSON.stringify(options)}`, async () => {
  const f = fixture(options);
  f.receive('请画一只猫', { chatType: 'private', peerId: peer }); await f.drain();
  assert.equal(f.models.length, 1, JSON.stringify(f.records));
  assert.equal(f.models[0].tools.some(tool => tool.name === 'wechat_generate_image'), options.expected);
  assert.equal(f.records.at(-1).state, 'sent'); assert.equal(f.sent.length, 1);
});

test('natural group decisions never acquire image-generation capability even with credentials', async () => {
  const f = fixture({ enabledAssets: 1 });
  f.receive('请画一只猫', { message: [{ type: 'at', data: { qq: accountId } }, { type: 'text', data: { text: '请画一只猫' } }] });
  const item = f.channel.queue.shift();
  item.naturalDecision = { trigger: 'count', smartSkip: true }; item.ambient = true;
  await processReply(f.channel, item);
  assert.equal(f.models.length, 1, JSON.stringify(f.records));
  assert.equal(f.models[0].tools.some(tool => tool.name === 'wechat_generate_image'), false);
});
