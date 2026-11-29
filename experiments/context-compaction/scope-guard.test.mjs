import assert from 'node:assert/strict';
import test from 'node:test';
import { ScopedEvidenceProjector } from './scope-projector.mjs';
import { selectScopedEvidence } from './scope-evidence.mjs';
import { RequestProjector } from './projector.mjs';
import { EvidenceProjector } from './evidence-projector.mjs';

test('all arms keep identical tool schemas before and after prepare', () => {
  const schemas = [];
  for (const Type of [RequestProjector, EvidenceProjector, ScopedEvidenceProjector]) {
    const p = new Type({ taskText: '核对资料', windowTokens: 5000, outputReserve: 512 });
    const tool = p.readerTool();
    const before = JSON.stringify(tool);
    p.prepare({ messages: [{ role: 'user', content: '核对资料' }], tools: [tool] });
    assert.equal(JSON.stringify(tool), before);
    schemas.push(before);
  }
  assert.equal(new Set(schemas).size, 1);
});

test('non-JSONL lookup preserves a tail keyword match', () => {
  const p = projector('NEEDLE');
  const { ref } = p.registerEvidence('tail', 'body', 'x'.repeat(5000) + 'NEEDLE');
  const result = p.read({ ref, query: 'NEEDLE', limit: 1000 });
  assert(result.matched);
  assert(result.matches.some(match => match.text.includes('NEEDLE')));
  assert(JSON.stringify(result).length <= 6000);
});

test('oversized linked query groups return advancing recoverable raw pages', () => {
  const p = projector('摄影报名费');
  const body = jsonl(Array.from({ length: 20 }, (_, i) => row('film', `更正：摄影报名费改为${100+i}元。`, i * 1000, { topicId: 'film' })));
  const { ref } = p.registerEvidence('linked', 'body', body);
  const result = p.read({ ref, query: '摄影报名费', offset: 0, limit: 800 });
  assert.equal(result.fallback, 'oversized-evidence-group-use-offset-pagination');
  assert(result.nextOffset > 0);
  assert.equal(result.text, body.slice(0, result.nextOffset));
});

const baseTime = Date.parse('2026-11-20T08:00:00+08:00');
const row = (speakerId, text, minute = 0, extras = {}) => ({ speaker: speakerId || '未知成员', speakerId, time: baseTime + minute * 60_000, text, ...extras });
const jsonl = records => records.map(record => JSON.stringify(record)).join('\n');
function projector(taskText, options = {}) {
  return new ScopedEvidenceProjector({ taskText, windowTokens: 5000, outputReserve: 512, keepRecent: 1,
    scope: 'scope-guard-test', contracts: { read_project_notes: { effect: 'read', omitFields: ['body'] } }, ...options });
}
function toolMessages(body) {
  return [
    { role: 'system', content: '完整保护的人物卡和请求条件。' },
    { role: 'assistant', content: '读取冻结只读资料。', tool_calls: [{ id: 'source-1', type: 'function', function: { name: 'read_project_notes', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'source-1', content: JSON.stringify({ revision: 'r1', body }) },
    { role: 'user', content: '按本条当前要求答复。' },
  ];
}

test('revision links are forward-only and budget pruning never leaves stale-only evidence', () => {
  const old = row('author-a', '明确更正：陶艺报名费用为100元。', 0, { topicId: 'pottery' });
  const latest = row('author-a', '陶艺报名费用为80元。', 60 * 24 * 2, { topicId: 'pottery' });
  const body = jsonl([old, latest]);
  for (const maxChars of [1100, 1600, 2400]) {
    const result = selectScopedEvidence(body, '陶艺报名费用多少钱？', { maxChars });
    assert(!result.revisionCandidates.some(link => link.line < link.relatedLine), 'a newer row cannot be linked back to an older correction');
    assert(result.revisionCandidates.every(link => result.excerpts.some(row => row.line === link.line) && result.excerpts.some(row => row.line === link.relatedLine)));
    if (!result.excerpts.some(item => item.line === 2)) assert(!result.excerpts.some(item => item.line === 1), 'never return only the superseded value');
  }
});

test('original subject hits outrank unrelated rows matching expanded generic terms', () => {
  const records = [row('spring', '春游每人80元。')];
  for (let index = 0; index < 8; index++) records.push(row(`gym-${index}`, '健身房报名费、年费、预算、价格、收费、价钱、开支、金额、多少钱、花费都还在核对。', 10_000_000 * (index + 1)));
  const result = selectScopedEvidence(jsonl(records), '春游费用', { maxChars: 6500 });
  assert(result.excerpts.some(item => item.line === 1));
  assert(!result.excerpts.slice(0, 8).every(item => item.line !== 1));
});

test('unknown blank speaker IDs do not create author-revision relationships', () => {
  const records = [row('', '陶艺报名费用为100元。')];
  for (let index = 0; index < 6; index++) records.push(row(`noise-${index}`, '窗边桌布今天晒干了。', index + 1));
  records.push(row('', '明确更正：木工班费用改成300元。', 8));
  const result = selectScopedEvidence(jsonl(records), '陶艺报名费用多少钱？', { maxChars: 1600 });
  assert.equal(result.scope.unknownAuthors, true);
  assert(!result.revisionCandidates.some(link => link.line === 8));
  assert(!result.excerpts.some(item => item.line === 8 && item.selection === 'same-author-topic-revision'));
});

test('serialized read responses never exceed the hard cap on malformed or oversized quoted text', () => {
  const p = projector('检查原文');
  const bodies = [
    String.fromCharCode(34).repeat(8000),
    JSON.stringify(row('author-a', String.fromCharCode(34).repeat(3000))),
  ];
  for (const body of bodies) {
    const { ref } = p.registerEvidence('read-' + body.length, 'body', body);
    const result = p.read({ ref, offset: 0, limit: 4000 });
    assert(JSON.stringify(result).length <= 6000);
    assert(result.text.length < 4000);
    assert(result.nextOffset > 0);
  }
});

test('query pagination advances through source offsets and terminates at EOF', () => {
  const records = Array.from({ length: 20 }, (_, index) => row('film-host', `摄影报名费为${100 + index}元。`, index * 180));
  const body = jsonl(records), p = projector('核对摄影报名费');
  const { ref } = p.registerEvidence('read-films', 'body', body);
  const first = p.read({ ref, query: '摄影报名费', offset: 0, limit: 1600 });
  assert(first.excerpts.length > 0);
  assert(first.nextOffset > 0);
  const second = p.read({ ref, query: '摄影报名费', offset: first.nextOffset, limit: 1600 });
  assert(second.excerpts.length > 0);
  assert(second.excerpts.some(item => item.offset >= first.nextOffset));
  const end = p.read({ ref, query: '摄影报名费', offset: body.length, limit: 1600 });
  assert.equal(end.excerpts.length, 0);
  assert.equal(end.nextOffset, null);
  assert.equal(end.unreturnedMatches, 0);
});

test('excerpt budget shrinks before stopping while protected messages remain byte-identical', () => {
  const records = Array.from({ length: 100 }, (_, index) => row('pottery', '陶艺报名费用为80元。' + '复核说明'.repeat(30), index * 10_000_000));
  const messages = toolMessages(jsonl(records)), original = structuredClone(messages), p = projector('陶艺报名费用', { windowTokens: 2000, excerptChars: 6500 });
  const prepared = p.prepare({ messages, tools: [p.readerTool()], maxTokens: 512 });
  assert(prepared.metrics.afterEstimate <= prepared.metrics.usableTokens);
  assert(prepared.metrics.excerptBudgetChars < 6500);
  assert.deepEqual(prepared.request.messages.filter(message => message.role !== 'tool'), original.filter(message => message.role !== 'tool'));
  assert.deepEqual(messages, original, 'the source request is never mutated');
  const projected = JSON.parse(prepared.request.messages[2].content);
  assert.equal(projected.revision, 'r1');
  assert(projected.body.omitted);
});
