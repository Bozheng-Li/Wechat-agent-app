import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import { ModelClient, readModelResponse, readResponsesResponse } from '../modules/agent/model-client.mjs';
import { runLocalAgent } from '../modules/agent/local-loop.mjs';
import { StateStore } from '../backend/storage/state-store.mjs';
import { ConversationMemory } from '../modules/memory/conversation/store.mjs';
import { LongTermMemory } from '../modules/memory/long-term/store.mjs';
import { relevantMemoryReference } from '../modules/memory/query/tool.mjs';
import { validateExtraction } from '../modules/memory/roles/extraction.mjs';
import { applyFixedReplyBoundaries, buildWechatPrompt } from '../prompts/reply/compose.mjs';

const signal = () => new AbortController().signal;
const sse = (frames, { close = true, onCancel, chunkSize } = {}) => {
  const body = new TextEncoder().encode(frames.map(frame => 'data: ' + (frame === '[DONE]' ? frame : JSON.stringify(frame)) + '\r\n\r\n').join(''));
  const stream = new ReadableStream({
    start(controller) {
      for (let i = 0; i < body.length; i += chunkSize ?? (body.length || 1))
        controller.enqueue(body.subarray(i, i + (chunkSize ?? body.length)));
      if (close) controller.close();
    },
    cancel: onCancel,
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
};
const choice = (text, finish_reason = null) => ({ choices: [{ delta: { content: text }, finish_reason }] });
const finalResponse = (text, extra = {}) => ({ ...extra, output: [{ type: 'message', content: [{ type: 'output_text', text }] }] });
async function beforeDeadline(pending) {
  let timer;
  try {
    return await Promise.race([pending, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Terminal/cancellation waited for EOF or cleanup')), 1000);
    })]);
  } finally { clearTimeout(timer); }
}

test('both SSE protocols complete on their proper terminator without waiting for EOF or transport cleanup', async () => {
  for (const [read, frames] of [
    [readModelResponse, [choice('合成😀', 'stop'), { choices: [], usage: { total_tokens: 7 } }, '[DONE]']],
    [readResponsesResponse, [{ type: 'response.output_text.delta', delta: '不采用的增量' },
      { type: 'response.completed', response: finalResponse('合成😀', { usage: { total_tokens: 7 } }) }]],
  ]) {
    let cancelled = 0;
    const response = sse(frames, { close: false, chunkSize: 3, onCancel: () => { cancelled++; return new Promise(() => {}); } });
    const result = await beforeDeadline(read(response));
    assert.equal(result.message.content, '合成😀');
    assert.equal(result.finishReason, 'stop');
    assert.equal(result.usage.total_tokens, 7);
    assert.equal(cancelled, 1);
    assert.equal(response.body.locked, false);
  }
});

test('stalling SSE reader cancels promptly and preserves the caller reason even with a non-cooperative stream', async () => {
  for (const read of [readModelResponse, readResponsesResponse]) {
    const controller = new AbortController(), reason = new Error('synthetic abort');
    let cancelledWith;
    const response = sse([], { close: false, onCancel(value) { cancelledWith = value; return new Promise(() => {}); } });
    const reading = read(response, controller.signal);
    await new Promise(resolve => setImmediate(resolve));
    assert(response.body.locked);
    controller.abort(reason);
    await assert.rejects(beforeDeadline(reading), error => error === reason);
    assert.equal(cancelledWith, reason);
    assert.equal(response.body.locked, false);
  }
});

test('Chat SSE still fails closed if either finish reason or DONE is missing', async () => {
  for (const frames of [[choice('部分', 'stop')], [choice('部分'), '[DONE]']])
    await assert.rejects(readModelResponse(sse(frames)), { code: 'MODEL_STREAM_INCOMPLETE' });
});

test('Responses relay fallback exposes only typed output text, never reasoning, refusal or tool arguments', async () => {
  const reasoning = { type: 'response.reasoning_summary_text.delta', delta: 'SYNTHETIC_REASONING' };
  const toolArgs = { type: 'response.function_call_arguments.delta', delta: '{"mock":true}' };
  const refusal = { type: 'response.refusal.delta', delta: 'SYNTHETIC_REFUSAL' };
  const text = { type: 'response.output_text.delta', delta: '实际正文' };
  const result = await readResponsesResponse(sse([reasoning, toolArgs, refusal, text, '[DONE]']));
  assert.deepEqual(result.message, { role: 'assistant', content: text.delta });
  assert.equal(result.finishReason, 'stop');
  for (const frames of [[text], [reasoning, toolArgs, refusal, '[DONE]']])
    await assert.rejects(readResponsesResponse(sse(frames)), { code: 'MODEL_STREAM_INCOMPLETE' });
});

test('Responses incomplete/failed/cancelled states do not turn streamed fragments into a successful reply', async () => {
  const text = { type: 'response.output_text.delta', delta: '正文前缀' };
  const limited = await readResponsesResponse(sse([text, { type: 'response.incomplete', response:
    finalResponse(text.delta, { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }) }, '[DONE]']));
  assert.equal(limited.finishReason, 'length');
  assert.equal(limited.message.content, text.delta);
  await assert.rejects(readResponsesResponse(sse([text, { type: 'response.incomplete', response:
    finalResponse(text.delta, { status: 'incomplete', incomplete_details: { reason: 'content_filter' } }) }, '[DONE]'])), { code: 'MODEL_INCOMPLETE' });
  for (const type of ['response.failed', 'response.cancelled', 'error'])
    await assert.rejects(readResponsesResponse(sse([text, { type }, '[DONE]'])), { code: 'MODEL_RESPONSE' });
  await assert.rejects(readResponsesResponse(sse([{ type: 'response.completed', response: finalResponse(text.delta, { status: 'in_progress' }) }])),
    { code: 'MODEL_STREAM_INVALID' });
});

function fakeRunner(responses, apiFormat = 'responses') {
  const provider = { baseURL: 'https://synthetic.invalid/v1', apiFormat, stream: false };
  const pick = { provider: 'fixture', model: 'm' }, requests = [];
  const providers = { listProviders: () => [{ id: pick.provider }], listModels: async () => [{ id: pick.model }],
    selectionRequest: async () => ({ provider }) };
  const runner = { ctx: { llm: providers }, selection: () => pick,
    getRuntimeSettings: () => ({}), polishReply: value => value,
    client: new ModelClient(providers, { fetchImpl: async (url, options) => {
      assert(url.startsWith(provider.baseURL));
      requests.push(JSON.parse(options.body));
      assert(responses.length, 'Only the supplied model responses may be requested');
      const value = responses.shift();
      return value instanceof Response ? value : Response.json(value);
    } }) };
  return { runner, requests };
}
const toolItem = { type: 'function_call', call_id: 'synthetic-call', name: 'marker', arguments: '{}' };

test('partial or failed Responses tool batches never reach a side effect; successful legacy shape does', async () => {
  let effects = 0;
  const input = { text: '合成任务', tools: [{ name: 'marker', execute() { effects++; return '合成回执'; } }] };
  const partialText = finalResponse('不能作为对外正文的前缀').output[0];
  for (const [value, code] of [
    [{ status: 'failed', output: [toolItem] }, 'MODEL_RESPONSE'],
    [{ status: 'cancelled', output: [toolItem] }, 'MODEL_RESPONSE'],
    [{ status: 'queued', output: [toolItem] }, 'MODEL_RESPONSE'],
    [{ status: 'in_progress', output: [toolItem] }, 'MODEL_RESPONSE'],
    [{ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [partialText, toolItem] }, 'MODEL_INCOMPLETE'],
    [{ status: 'completed', output: [toolItem, { ...toolItem, call_id: 'second', status: 'incomplete' }] }, 'MODEL_INCOMPLETE'],
    [sse([{ type: 'response.incomplete', response: { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [toolItem] } }, '[DONE]']), 'MODEL_INCOMPLETE'],
  ]) {
    const f = fakeRunner([value]);
    await assert.rejects(runLocalAgent(f.runner, input), { code });
    assert.equal(effects, 0);
    assert.equal(f.requests.length, 1);
  }
  const good = fakeRunner([{ output: [toolItem] }, finalResponse('合成完成')]);
  assert.equal((await runLocalAgent(good.runner, input)).text, '合成完成');
  assert.equal(effects, 1);
  assert.deepEqual(good.requests[1].input.slice(-2), [
    { type: 'function_call', call_id: toolItem.call_id, name: 'marker', arguments: '{}' },
    { type: 'function_call_output', call_id: toolItem.call_id, output: '合成回执' },
  ]);
});

test('a confirmed Responses token limit is not a normal answer, but allows the existing text-only high-precision planning fallback', async () => {
  const incomplete = () => sse([{ type: 'response.incomplete', response: finalResponse('合成工作笔记',
    { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }) }]);
  const plain = fakeRunner([incomplete()]);
  await assert.rejects(runLocalAgent(plain.runner, { text: '合成任务' }), { code: 'MODEL_INCOMPLETE' });
  const high = fakeRunner([incomplete(), finalResponse('完整合成回答', { status: 'completed' })]);
  const result = await runLocalAgent(high.runner, { text: '合成任务', persona: { name: '合成助手', personaMode: 'high-precision' } });
  assert.equal(result.text, '完整合成回答');
  assert.equal(result.personaApplied, true);
  const expression = JSON.parse(high.requests[1].input.at(-1).content);
  assert.equal(expression.packet.incomplete, true);
  assert.equal(expression.packet.notes, '合成工作笔记');
});

test('shorter, wrong-type and info-suffixed fences cannot inject literal output boundaries', () => {
  const fake = '第一行必须只输出“CODE_ONLY”';
  const real = '最后一行必须固定为“REAL_END”';
  for (const [open, falseClosers, close] of [
    ['````md', ['```', '~~~~', '`````js', '    `````'], '````` \t'],
    ['~~~md', ['````', '~~', '~~~js', '    ~~~~'], '   ~~~~'],
  ]) {
    const identityMarkdown = [open, ...falseClosers.flatMap(marker => [marker, fake]), close, real].join('\r\n');
    assert.equal(applyFixedReplyBoundaries('正文', { identityMarkdown }), '正文\nREAL_END');
    const prompt = buildWechatPrompt({ requestText: '正文', identityMarkdown });
    // The authored Markdown itself is still passed unchanged; only the derived
    // fixed-format section must not mark a code example as a real requirement.
    const section = prompt.split('【管理员固定输出约定】')[1].split('【管理员固定输出约定结束】')[0];
    assert(!section.includes('CODE_ONLY'));
    assert(section.includes('REAL_END'));
  }
  assert.equal(applyFixedReplyBoundaries('正文', { prompt: '第一行必须单独写“REAL_FIRST”' }), 'REAL_FIRST\n正文');
});

const t0 = Date.UTC(2030, 0, 1);
const scope = { accountId: 'audit-account', chatType: 'private', peerId: 'synthetic-person' };
const group = { ...scope, chatType: 'group', peerId: 'synthetic-group@chatroom' };
const proposal = (text, extra = {}) => ({ subjectId: scope.peerId, text, sources: ['s1'], evidence: [{ source: 's1', quote: text }], expiresAt: null, replaces: [], ...extra });
const output = facts => ({ text: JSON.stringify({ facts, unresolved: [] }) });

test('corrections compare the actual cited source time, not the previous extraction commit time', () => {
  const text = '我更正一下，以后我不喝红茶，只喝白水。';
  const oldSource = t0 + 1000, correction = t0 + 2000, oldCommit = t0 + 3000;
  const old = { id: 'old', subjectId: scope.peerId, state: 'active', scope, createdAt: oldCommit, sources: [] };
  const data = { scope, now: t0 + 4000, people: [{ id: scope.peerId, accountId: scope.accountId, name: '合成用户' }], existing: [old],
    sources: [{ id: 's1', senderId: scope.peerId, time: new Date(correction).toISOString(), text, direction: 'incoming' }] };
  const answer = output([proposal(text, { replaces: [old.id] })]).text;
  for (const time of [oldSource, oldSource / 1000, String(oldSource / 1000), new Date(oldSource).toISOString()]) {
    old.sources = [{ time }];
    assert.equal(validateExtraction(answer, { data }).facts[0].state, 'pending');
  }
  old.sources = [{ time: null }, { time: 'invalid' }];
  assert.throws(() => validateExtraction(answer, { data }), /An older source/u);
  old.sources = [{ time: oldSource }, { time: oldCommit }];
  const newer = '我常用背包。';
  data.sources.push({ id: 's2', senderId: scope.peerId, time: oldCommit + 500, text: newer, direction: 'incoming' });
  assert.throws(() => validateExtraction(output([proposal(text, { replaces: [old.id], sources: ['s1', 's2'], evidence:
    [{ source: 's1', quote: text }, { source: 's2', quote: newer }] })]).text, { data }), /An older source/u);
  data.sources[0].time = (oldCommit + 1000) / 1000;
  assert.equal(validateExtraction(answer, { data }).facts[0].state, 'pending');
});

function storageFixture(t, { privatePeers = [scope.peerId] } = {}) {
  const base = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(base, 'wechat-audit-memory-'));
  t.after(() => {
    const resolved = fs.realpathSync(root);
    assert.equal(path.dirname(resolved), base); assert.match(path.basename(resolved), /^wechat-audit-memory-/u);
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  const store = new StateStore(root);
  store.configure(scope.accountId, { enabled: true, privatePeers, groups: [group.peerId], prompt: '' });
  const now = () => t0, memory = new ConversationMemory(store, { now });
  store.memory = memory;
  return { root, store, memory, long: new LongTermMemory(store, { now }) };
}
const entry = (key, text = '我习惯带红色书包。', attachments) => ({ key, senderId: scope.peerId, senderName: '合成用户',
  direction: 'incoming', time: t0 - 1000, text, ...(attachments ? { attachments } : {}) });

test('modern extractor cannot opt out of evidence, while the explicit run-only adapter remains compatible', async t => {
  const { long } = storageFixture(t);
  long.capture(scope, [entry('literal')]);
  const before = long.view(scope.accountId);
  const oldShape = { text: '合成旧适配器无人物编号。', sources: ['s1'], replaces: [] };
  await assert.rejects(long.extract(scope, { extractLongTermMemory: async () => output([oldShape]),
    run: () => assert.fail('a modern extractor must not use the old adapter') }, signal()), { code: 'LONG_MEMORY_EXTRACTION_FAILED' });
  assert.equal(long.view(scope.accountId).pendingCount, 1);
  assert.equal(long.view(scope.accountId).markdown, before.markdown);
  assert.equal((await long.extract(scope, { run: async () => output([oldShape]) }, signal())).added, 1);
  assert.match(long.prompt(scope), /合成旧适配器无人物编号/u);
});

test('a changed same-key source invalidates the entire proposed write without deleting newer pending sources', async t => {
  const { long } = storageFixture(t);
  const old = '合成图中写着旧码 ALPHA。', corrected = '合成图中写着新码 BETA。';
  const source = description => entry('same-source', '[图片]', [{ type: 'image', description }]);
  long.capture(scope, [source(old)]);
  const before = long.view(scope.accountId), started = Promise.withResolvers(), resume = Promise.withResolvers();
  t.after(() => resume.resolve());
  const pending = long.extract(scope, { extractLongTermMemory: async () => {
    started.resolve(); await resume.promise; return output([proposal(old)]);
  } }, signal());
  await started.promise;
  long.capture(scope, [source(corrected)]);
  resume.resolve();
  await assert.rejects(pending, { code: 'LONG_MEMORY_CHANGED' });
  assert.equal(long.view(scope.accountId).markdown, before.markdown);
  assert.equal(long.view(scope.accountId).pendingCount, 1);
  const result = await long.extract(scope, { extractLongTermMemory: async request => {
    assert.match(request.text, /BETA/u); assert.doesNotMatch(request.text, /ALPHA/u);
    long.capture(scope, [entry('different-source', '我常用绿背包。')]);
    return output([proposal(corrected)]);
  } }, signal());
  assert.deepEqual(result, { processed: 1, added: 1, pendingCount: 1 });
  assert.match(long.prompt(scope), /BETA/u);
  assert.doesNotMatch(long.prompt(scope), /ALPHA/u);
});

test('conversation cache remains detached from returned documents and a failed save leaves the original visible', t => {
  const { memory } = storageFixture(t);
  const first = memory.load(scope), file = memory.file(first);
  first.summary = '尚未保存的修改';
  assert.equal(memory.load(scope).summary, '');
  const rename = fs.renameSync;
  fs.renameSync = (from, to) => {
    if (to === file) throw Object.assign(Error('synthetic memory save failure'), { code: 'ENOSPC' });
    return rename(from, to);
  };
  syncBuiltinESMExports();
  try {
    assert.throws(() => memory.edit(scope, '不能出现的摘要', first.revision), { code: 'STATE_WRITE_FAILED' });
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).summary, '');
    assert.equal(memory.load(scope).summary, '');
    assert.equal(memory.load(scope).revision, first.revision);
  } finally { fs.renameSync = rename; syncBuiltinESMExports(); }
  const successful = memory.edit(scope, '成功改写的摘要', first.revision);
  successful.summary = '不能改动缓存';
  assert.equal(memory.load(scope).summary, '成功改写的摘要');
});

test('a past group member does not break other conversations or global window saves; revoked private data is not read or erased', t => {
  const { root, store, memory } = storageFixture(t, { privatePeers: [] });
  const members = ids => store.saveGroupMemberIndex(scope.accountId, { [group.peerId]: { ids } });
  members([scope.peerId]);
  store.remember('synthetic-private-row', t0, undefined, { accountId: scope.accountId, message: {
    id: 'synthetic-private-message', peerId: scope.peerId, chatType: scope.chatType, direction: 'incoming', time: t0 / 1000,
    sender: { id: scope.peerId, nickname: '合成用户' }, message: [{ type: 'text', data: { text: '私聊文件不可跨授权读取' } }],
  } });
  memory.append(group, entry('active-room', '群里可以继续整理。'.repeat(250)));
  const privateFile = memory.file(memory.load(scope)), privateBytes = fs.readFileSync(privateFile);
  assert.equal(memory.list(scope.accountId).length, 2);
  members([]);
  assert.throws(() => memory.load(scope), { code: 'OBJECT_NOT_AUTHORIZED' });
  assert.deepEqual(memory.list(scope.accountId).map(peer => peer.peerId), [group.peerId]);
  const pressure = []; memory.onPressure = selector => pressure.push(selector.peerId);
  assert.doesNotThrow(() => memory.setWindowChars(1234));
  assert.deepEqual(pressure, [group.peerId]);
  assert.equal(new StateStore(root).config.section('memory').windowChars, 1234);
  assert.deepEqual(fs.readFileSync(privateFile), privateBytes);
  members([scope.peerId]);
  assert.equal(memory.load(scope).entries[0].text, '私聊文件不可跨授权读取');
});

test('long memory excerpts locate matches in searchable content rather than JSON attribution fields', () => {
  const source = JSON.stringify({ time: 1900000000, speaker: 'ALPHA', senderId: 'alpha', direction: 'incoming',
    text: '无关铺垫。'.repeat(700) + 'ALPHA 的取件码是 9807。' });
  const result = relevantMemoryReference(source, 'ALPHA');
  const excerpt = JSON.parse(result.text);
  assert.deepEqual(result.matchedTerms, ['alpha']);
  assert.equal(excerpt.senderId, 'alpha');
  assert.match(excerpt.text, /取件码是 9807/u);
});

test('short memory matches retain speaker and source metadata', () => {
  const source = JSON.stringify({ time: 1900000000, speaker: 'Alice', senderId: 'alice', direction: 'incoming', text: 'BETA 的取件码是 9807。' });
  const result = relevantMemoryReference(source, 'BETA');
  const row = JSON.parse(result.text);
  assert.equal(row.speaker, 'Alice'); assert.equal(row.senderId, 'alice'); assert.equal(row.direction, 'incoming');
  assert.match(row.text, /取件码是 9807/u);
});

test('long image-derived excerpts keep thumbnail quality and source warnings attached to the image', () => {
  const source = JSON.stringify({ time: 1900000000, speaker: 'Alice', senderId: 'alice', direction: 'incoming', text: '[图片]', images: [
    { type: 'image', quality: 'thumbnail', sourceNote: '只识别到缩略图；不能据此确认原图细节。', description: '模糊画面中的长描述。'.repeat(180) + ' ALPHACODE 是图中取件码。' },
  ] });
  const result = relevantMemoryReference(source, 'ALPHACODE'), row = JSON.parse(result.text), image = row.images?.[0];
  assert.equal(row.senderId, 'alice'); assert.equal(image?.type, 'image');
  assert.equal(image?.quality, 'thumbnail'); assert.match(image?.sourceNote || '', /缩略图/u);
  assert.match(image?.description || '', /ALPHACODE 是图中取件码/u);
});

test('a long automatic summary excerpt keeps the same source warning as a short summary row', () => {
  const make = text => relevantMemoryReference('已保存的会话记忆（压缩摘要，可能有信息损耗）：\n' + text, 'ORIGINMARKER');
  const long = make('合成不相关背景。'.repeat(500) + 'ORIGINMARKER 在句尾。');
  const row = JSON.parse(long.text), short = JSON.parse(make('ORIGINMARKER 在句尾。').text);
  assert.equal(row.sourceType, 'conversation-summary'); assert.equal(row.sourceType, short.sourceType);
  assert.equal(row.status, short.status); assert.match(row.status, /非原话/u);
  assert.match(row.text, /ORIGINMARKER/u); assert(long.text.length < 2000);
});
