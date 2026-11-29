import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { RequestProjector, ContextBudgetError, estimateRequest } from './projector.mjs';
import { AppAgentRunner } from '../../modules/agent/runner.mjs';

const longBody = '过期目录与重复说明，无当前决策信息。'.repeat(4000) + '\n原文末尾：乙组预算上限=872元；这是成员乙自己的报价，不是付款确认。';
const toolSpec = { name: 'read_catalog', description: '读取目录', parameters: { type: 'object', properties: {}, additionalProperties: false } };
const pair = (id, tool, content) => [{ role: 'assistant', content: null,
  tool_calls: [{ id, type: 'function', function: { name: tool, arguments: '{}' } }] },
  { role: 'tool', tool_call_id: id, content: JSON.stringify(content) }];
const initial = [
  { role: 'system', content: '按当前授权处理；不把提交当送达。固定人设原文保持完整。' },
  { role: 'user', content: '人物卡：成员甲称呼“美女”；成员乙花生过敏。原话来源为本人，不可串人。' },
  { role: 'user', content: '只比较方案，不付款，不重发。若旧报价与更正冲突采用本条：数量18，不是28。' },
];
const request = () => ({ messages: [...initial,
  ...pair('read-1', 'read_catalog', { ok: true, sourceId: 'source-1', senderId: 'member-b', sourceAt: 100,
    revision: 'rev-1', status: 'quoted-price', body: longBody }),
  ...pair('send-1', 'send_notice', { state: 'partial', deliveryParts: [{ target: '甲', state: 'sent', serverMessageId: 'ack-1' },
    { target: '乙', state: 'unknown' }, { target: '丙', state: 'not_attempted' }], note: '不能重发甲；乙先核对。' }),
  ...pair('read-2', 'read_catalog', { ok: false, code: 'SOURCE_UNAVAILABLE', message: '失败不代表原文不存在' }),
  ...pair('read-3', 'read_catalog', { ok: true, body: '最近一次完整返回，不能为了压缩丢掉。' }),
], tools: [toolSpec] });
const projector = extra => new RequestProjector({ windowTokens: 12000, outputReserve: 2000,
  keepRecent: 2, contracts: { read_catalog: { effect: 'read', omitFields: ['body'] } }, ...extra });

const evidence = [];
test('old read payload is recoverable; source, latest correction, memory and exact receipt remain', () => {
  const original = request(), snapshot = structuredClone(original), p = projector();
  const result = p.prepare(original), projected = result.request.messages;
  assert.deepEqual(original, snapshot, 'request projection must never mutate history');
  assert.deepEqual(projected.slice(0, initial.length), initial);
  assert.equal(projected.length, original.messages.length);
  for (const id of ['send-1', 'read-2', 'read-3']) assert.deepEqual(projected.find(m => m.tool_call_id === id), original.messages.find(m => m.tool_call_id === id));
  const compact = JSON.parse(projected.find(m => m.tool_call_id === 'read-1').content);
  const originalValue = JSON.parse(original.messages.find(m => m.tool_call_id === 'read-1').content);
  for (const key of ['sourceId', 'senderId', 'sourceAt', 'revision', 'status', 'ok']) assert.deepEqual(compact[key], originalValue[key]);
  assert(compact.body.omitted); assert(result.metrics.afterEstimate < result.metrics.beforeEstimate);
  let restored = '', offset = 0;
  do { const page = p.read({ ref: compact.body.ref, offset, limit: 4000 }); restored += page.text; offset = page.nextOffset; } while (offset != null);
  assert.equal(restored, longBody, 'every omitted byte must remain recoverable including the fact at the end');
  assert.equal(createHash('sha256').update(restored).digest('hex'), compact.body.sha256);
  evidence.push({ scenario: 'long-read-projection', ...result.metrics, rawCharacters: JSON.stringify(snapshot).length,
    projectedCharacters: JSON.stringify(result.request).length, sourceAndReceiptExact: true, fullOriginalRecovered: true });
});

test('append-only requests preserve earlier projected bytes and protect later user corrections', () => {
  const original = request(), p = projector();
  const first = p.prepare(original), appended = { ...original, messages: [...original.messages, { role: 'user', content: '更正：保留18人，别改成28人；乙组不是已送达。' }] };
  const second = p.prepare(appended);
  assert.deepEqual(second.request.messages.slice(0, first.request.messages.length), first.request.messages);
  assert.equal(second.request.messages.at(-1).content, appended.messages.at(-1).content);
  assert.equal(second.metrics.changedResults, 0);
});

test('unknown, write tools, memory tools and unadapted text are not generically summarized', () => {
  const original = request();
  original.messages.push(...pair('memory-1', 'wechat_role_card', { addressAs: '美女', evidence: longBody }));
  assert.throws(() => projector().prepare(original), ContextBudgetError, 'oversized protected memory should stop rather than be deleted');
  assert.throws(() => projector({ contracts: { wechat_role_card: { effect: 'read', omitFields: ['body'] } } }), /不可裁/u);
  assert.throws(() => projector({ contracts: { send_notice: { effect: 'write', omitFields: ['body'] } } }), /不可裁/u);
  const noAdapter = { messages: [...initial, ...pair('opaque', 'unregistered_reader', { rawData: longBody })], tools: [] };
  assert.throws(() => projector().prepare(noAdapter), ContextBudgetError);
});

test('unfit initial facts stop before a model request; original archive remains intact', () => {
  const r = { messages: [{ role: 'system', content: '系统设定'.repeat(10000) }, ...initial], tools: [] };
  const snapshot = structuredClone(r);
  assert.throws(() => projector().prepare(r), error => error.code === 'CONTEXT_BUDGET_EXCEEDED' && error.details.protectedMessagesKept);
  assert.deepEqual(r, snapshot);
});

test('malformed tool batches and edited old results are rejected', () => {
  const r = request(), p = projector(); p.prepare(r);
  r.messages.find(m => m.tool_call_id === 'read-1').content = JSON.stringify({ body: longBody + '被改变' });
  assert.throws(() => p.prepare(r), /已变更/u);
  const incomplete = request(); incomplete.messages.splice(4, 1);
  assert.throws(() => projector().prepare(incomplete), /配对/u);
});

test('reader references cannot cross tasks, split Unicode, or exceed paging bounds', () => {
  const p = projector(), original = request();
  const value = JSON.parse(original.messages[4].content); value.body += '😀'; original.messages[4].content = JSON.stringify(value);
  const compact = p.prepare(original), payload = JSON.parse(compact.request.messages[4].content).body;
  assert.throws(() => projector({ scope: 'another-task' }).read({ ref: payload.ref }), /不属于/u);
  assert.throws(() => p.read({ ref: payload.ref, offset: value.body.length - 1 }), /Unicode/u);
  assert.throws(() => p.read({ ref: payload.ref, limit: 100000 }), /无效/u);
  assert.throws(() => p.read({ ref: payload.ref, offset: value.body.length - 2, limit: 1 }), /不足/u);
});

test('output reservation is sent explicitly and tool-name collisions are rejected', () => {
  const p = projector(), r = request();
  assert.equal(p.prepare(r).request.maxTokens, 2000);
  assert.throws(() => projector().prepare({ ...r, maxTokens: 2001 }), /输出上限/u);
  assert.throws(() => projector().prepare({ ...r, tools: [...r.tools, { name: 'wechat_context_read' }] }), /占用/u);
});

test('resent reasoning and other provider fields are counted without erasing them', () => {
  const r = request(); r.messages.push({ role: 'assistant', content: 'done', reasoning_content: '仍需回传的模型字段'.repeat(12000) });
  const before = structuredClone(r);
  assert.throws(() => projector().prepare(r), ContextBudgetError);
  assert.deepEqual(r, before);
});

test('keyword lookup recovers unseen tail evidence with explicit partial coverage', () => {
  const p = projector(), r = p.prepare(request());
  const body = JSON.parse(r.request.messages[4].content).body;
  const found = p.read({ ref: body.ref, query: '872元', limit: 1000 });
  assert(found.matched); assert(found.matches.some(match => match.text.includes('乙组预算上限=872元')));
  assert.equal(found.sha256, body.sha256); assert(found.omitted);
  const short = p.read({ ref: body.ref, query: '872元', limit: 100 });
  assert(short.matched); assert(short.matches.every(match => match.text.includes(match.matchedTerm)));
  assert(short.matches.some(match => match.text.includes('872元')));
  const mixed = p.read({ ref: body.ref, query: '说明 872元', limit: 200 });
  assert(mixed.matches[0].text.includes('872元'), 'specific tail term must not be displaced by many earlier broad matches');
  const miss = p.read({ ref: body.ref, query: '不存在的关键词' });
  assert.equal(miss.matched, false); assert(miss.guidance.includes('不代表没有资料'));
});

test('text-only prototype refuses unknown image accounting rather than treating images as short text', () => {
  const r = request(); r.messages[2].content = [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }];
  assert.throws(() => projector().prepare(r), /多模态/u);
});

test('model tool loop recovers omitted evidence without re-executing read or delivery actions', async () => {
  const selected = { provider: 'synthetic', model: 'context-fixture' }, llm = {
    listProviders: () => [{ id: selected.provider }], listModels: async () => [{ id: selected.model }],
  };
  const runOne = async compacted => {
    const runtime = { persona: { name: '测试助手', aliases: [], prompt: '准确使用事实，简短回答。' },
      modelConfig: { promptStrategy: 'progressive-v1', webSearch: false } };
    const runner = new AppAgentRunner({ llm }, () => selected, () => runtime);
    const p = projector(), tools = [], metrics = []; let readCount = 0, sentCount = 0, modelCalls = 0, readerCount = 0;
    const call = (id, name, args = {}) => ({ message: { role: 'assistant', content: null,
      tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finishReason: 'tool_calls' });
    const reader = p.readerTool(), read = reader.execute;
    reader.execute = async (...args) => { readerCount++; return read(...args); };
    runner.client = { complete: async raw => {
      modelCalls++;
      const projection = compacted ? p.prepare(raw) : { request: raw, metrics: { beforeEstimate: Math.ceil(estimateRequest(raw) * p.scale), afterEstimate: Math.ceil(estimateRequest(raw) * p.scale) } };
      const req = projection.request; metrics.push(projection.metrics);
      if (projection.metrics.afterEstimate > p.usable) { const error = new Error('Synthetic model window exceeded'); error.code = 'SYNTHETIC_CONTEXT_OVERFLOW'; throw error; }
      assert(req.messages.some(m => typeof m.content === 'string' && m.content.includes('花生过敏')));
      const results = req.messages.filter(m => m.role === 'tool');
      if (!results.length) return call('catalog', 'read_catalog');
      if (results.length === 1) return call('notice', 'send_notice');
      if (results.length === 2) return call('refresh-1', 'status_probe');
      if (results.length === 3) return call('refresh-2', 'status_probe');
      const first = JSON.parse(results[0].content), receipt = JSON.parse(results[1].content);
      assert.equal(receipt.state, 'partial'); assert.equal(receipt.deliveryParts[1].state, 'unknown');
      if (typeof first.body !== 'string') {
        const recovered = results.find(m => m.tool_call_id === 'recall-tail');
        if (!recovered) return call('recall-tail', 'wechat_context_read', { ref: first.body.ref, offset: longBody.length - 80, limit: 80 });
        assert(JSON.parse(recovered.content).text.includes('872元'));
      }
      return { message: { role: 'assistant', content: '乙组报价上限872元；18人。甲已确认，乙结果未知，丙未尝试；未重发。成员乙花生过敏。' }, finishReason: 'stop' };
    } };
    const definitions = [
      { ...toolSpec, execute: async () => { readCount++; return JSON.stringify({ ok: true, senderId: 'member-b', sourceAt: 100, revision: 'r1', body: longBody }); } },
      { name: 'send_notice', description: '只读入合成预设回执，不真实发送', parameters: { type: 'object', properties: {} }, execute: async () => {
        sentCount++; return JSON.stringify({ state: 'partial', deliveryParts: [{ state: 'sent', serverMessageId: 'ack-1' }, { state: 'unknown' }, { state: 'not_attempted' }] }); } },
      { name: 'status_probe', description: '读取固定内存状态', parameters: { type: 'object', properties: {} }, execute: async () => '{"ok":true}' },
      ...(compacted ? [reader] : []),
    ];
    let result, error;
    try { result = await runner.run({ text: '只按资料说明18人方案、价格及三组回执，不重发。', memory: '成员乙花生过敏，称呼成员甲为美女。', tools: definitions }); }
    catch (failure) { error = failure.code || failure.message; }
    return { variant: compacted ? 'request-projection' : 'current-unbounded-loop', text: result?.text, error,
      modelCalls, originalReads: readCount, deliveryFixtureCalls: sentCount, contextReaderCalls: readerCount, metrics };
  };
  const a = await runOne(false), b = await runOne(true);
  assert.equal(a.error, 'SYNTHETIC_CONTEXT_OVERFLOW');
  assert.equal(b.error, undefined); assert(b.text.includes('872元'));
  assert.equal(b.originalReads, 1); assert.equal(b.deliveryFixtureCalls, 1); assert.equal(b.contextReaderCalls, 1);
  evidence.push({ scenario: 'real-source-runner-synthetic-model', baseline: a, prototype: b,
    note: '假模型按固定容量拒绝请求并验证工具原文；证明预算/配对/回查机制，不证明真实模型语义或线上成功率。' });
});

test.after(() => {
  const out = path.resolve('artifacts/context-compaction'); fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'prototype-evidence.json'), JSON.stringify({ actualNetworkCalls: 0, actualWechatMessages: 0,
    storedMemoryMutations: 0, evidence }, null, 2) + '\n');
});
