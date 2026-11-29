import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { parseSourceRecords, readSourceMessages, selectEvidence } from './evidence.mjs';
import { EvidenceProjector } from './evidence-projector.mjs';

const startTime = Date.parse('2031-06-09T04:00:00Z');

function source(speakerId, text, minute = 0, speaker = '成员甲') {
  return { speaker, speakerId, time: startTime + minute * 60_000, text };
}

function jsonl(records) {
  return records.map(record => JSON.stringify(record)).join('\n');
}

function toolTurn(id, name, payload) {
  return [
    { role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: '{}' } }] },
    { role: 'tool', tool_call_id: id, content: JSON.stringify(payload) },
  ];
}

function makeProjector(taskText, options = {}) {
  return new EvidenceProjector({
    taskText,
    windowTokens: 5000,
    outputReserve: 512,
    keepRecent: 1,
    scope: 'synthetic-evidence-guard',
    contracts: { read_project_notes: { effect: 'read', omitFields: ['body'] } },
    ...options,
  });
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

test('identical text and display names retain distinct author IDs and source lines', () => {
  const first = source('member-a', '我只负责核对铜铃清单。');
  const second = source('member-b', first.text, 1);
  const body = [JSON.stringify(first), '', JSON.stringify(second)].join('\n');
  const evidence = selectEvidence(body, '哪位负责核对铜铃清单？');

  assert.deepEqual(evidence.excerpts.map(({ line }) => line), [1, 3]);
  assert.deepEqual(evidence.excerpts.map(({ record }) => record), [first, second]);
  for (const { offset, endOffset, record } of evidence.excerpts) {
    assert.equal(body.slice(offset, endOffset), JSON.stringify(record));
  }
});

test('matching an earlier proposal retains nearby author corrections and other members’ qualifications', () => {
  const proposal = source('member-a', '百叶窗养护的报价上限是1400元。');
  const decline = source('member-b', '我只负责看清单，没答应签字。', 1, '成员乙');
  const filler = source('member-b', '工具箱已经送到。', 2, '成员乙');
  const correction = source('member-a', '刚才那条作废，上限改成980元。', 3);
  const unrelated = source('member-a', '另外，旧志愿者名单作废。', 120);
  const evidence = selectEvidence(jsonl([proposal, decline, filler, correction, unrelated]), '百叶窗养护的报价上限是多少？', {
    maxSeeds: 1,
    before: 0,
    after: 1,
  });

  assert.deepEqual(evidence.excerpts.map(({ record }) => record), [proposal, decline, correction]);
  assert.equal(evidence.omitted, true);
});

test('a tight budget keeps the author’s later correction ahead of a weaker keyword hit', () => {
  const proposal = source('member-a', '百叶窗养护的报价上限是1400元。', 0, '工坊甲');
  const acknowledgement = source('member-b', '报价单我看过了。', 1, '工坊乙');
  const correction = source('member-a', '刚才作废，改成980元。', 2, '工坊甲');
  const body = jsonl([proposal, acknowledgement, correction]);

  for (const maxChars of [650, 750]) {
    const evidence = selectEvidence(body, '百叶窗养护的报价上限是多少？', { maxChars });
    assert.deepEqual(evidence.excerpts.map(({ record }) => record), [proposal, correction], `budget ${maxChars}`);
    assert.equal(evidence.omitted, true);
    assert(JSON.stringify(evidence).length <= maxChars);
  }
});

test('normalized query matching still points to exact original JSONL offsets', () => {
  const first = source('member-a', 'İ 和 😀 都属于上一条备注。');
  const second = source('member-b', '图纸标识 ＦＩＬＭ＿１７，类型仍待确认。', 1, '成员乙');
  const body = [JSON.stringify(first), '', JSON.stringify(second)].join('\r\n');
  const [firstRow, secondRow] = parseSourceRecords(body);
  assert.equal(firstRow.line, 1);
  assert.equal(secondRow.line, 3);

  const evidence = selectEvidence(body, 'film_17', { before: 0, after: 0 });
  assert.deepEqual(evidence.excerpts.map(({ line, record }) => ({ line, record })), [{ line: 3, record: second }]);
  const hit = evidence.excerpts[0];
  assert.deepEqual(JSON.parse(body.slice(hit.offset, hit.endOffset)), second);
  assert.equal(body.indexOf(JSON.stringify(second)), hit.offset);
  const lookup = readSourceMessages(body, { query: 'film_17', limit: 1600 });
  assert(lookup.excerpts.some(({ line, record }) => line === 3 && record.text === second.text));
});

test('a lexical miss preserves partial-coverage semantics', () => {
  const body = jsonl([source('member-a', '纸雕说明已更新。'), source('member-b', '编号仍待确认。', 1)]);
  const evidence = selectEvidence(body, '鲸落摄影展');

  assert.equal(evidence.available, true);
  assert.deepEqual(evidence.excerpts, []);
  assert.equal(evidence.totalRecords, 2);
  assert.equal(evidence.noLexicalMatch, true);
  assert.equal(evidence.omitted, true);
  assert.match(evidence.guidance, /不(?:表示|代表|等于).*没有/u);
});

test('oversized source records stay recoverable through the original reference and paging', () => {
  const short = source('member-a', '柜子先不挪。');
  const long = source('member-b', `星图标注归属成员乙。${'校勘说明仍需逐行核对。'.repeat(700)}末尾补充：目前只是试排。`, 1, '成员乙');
  const body = jsonl([short, long]);
  const p = makeProjector('星图标注归给谁？', { excerptChars: 500 });
  const protectedMemory = { role: 'system', content: '人物卡原文。成员甲和成员乙是不同人物。' };
  const latestRequest = { role: 'user', content: '只核对星图标注归属，保留原话。' };
  const document = toolTurn('source-1', 'read_project_notes', { revision: 'r1', body });
  const receipt = toolTurn('receipt-1', 'read_status_snapshot', {
    state: 'partial', items: [{ target: '甲', state: 'sent' }, { target: '乙', state: 'unknown' }],
  });
  const messages = [protectedMemory, ...document, ...receipt, latestRequest];
  const original = structuredClone(messages);
  const prepared = p.prepare({ messages, tools: [p.readerTool()] }).request;
  const compact = JSON.parse(prepared.messages[2].content).body;

  assert.deepEqual(messages, original);
  assert.deepEqual(prepared.messages.filter(message => message.tool_call_id !== 'source-1'), original.filter(message => message.tool_call_id !== 'source-1'));
  assert.equal(compact.omitted, true);
  assert.equal(compact.sha256, sha256(body));
  assert.equal(compact.evidence.omitted, true);
  assert(!compact.evidence.excerpts.some(({ record }) => record.speakerId === long.speakerId));
  assert.match(compact.note + compact.evidence.guidance, /部分资料|省略/u);

  let offset = body.indexOf(JSON.stringify(long));
  const firstOffset = offset;
  let recovered = '';
  while (offset !== null) {
    const page = p.read({ ref: compact.ref, offset, limit: 4000 });
    assert.equal(page.sha256, compact.sha256);
    assert.equal(page.offset, offset);
    assert(page.text.length > 0);
    assert(page.nextOffset === null || page.nextOffset > offset);
    recovered += page.text;
    offset = page.nextOffset;
  }
  assert.equal(recovered, body.slice(firstOffset));
});

test('serialized excerpts and their metadata fit the excerpt budget', () => {
  const body = jsonl(Array.from({ length: 12 }, (_, index) => source(`member-${index}`, `搪瓷样片第${index}批等待验收。`, index)));
  const maxChars = 800;
  const evidence = selectEvidence(body, '搪瓷样片验收', { maxChars });
  assert(evidence.excerpts.length > 1);
  const serializedChars = JSON.stringify(evidence).length;
  assert(serializedChars <= maxChars, `serialized evidence uses ${serializedChars} characters with a budget of ${maxChars}`);
});

test('near-threshold documents never grow when excerpts are added', () => {
  const body = jsonl(Array.from({ length: 16 }, (_, index) => source(
    `member-${index}`, `工坊门牌预算第${index}条核对记录，状态等待确认。`, index,
  )));
  assert(body.length >= 1200);
  const [, result] = toolTurn('near-threshold', 'read_project_notes', { revision: 'r1', body });
  const p = makeProjector('工坊门牌预算核对', { excerptChars: 6500 });
  const projected = p.shrink(result, { tool: 'read_project_notes', round: 0 });

  assert(projected === null || projected.length < result.content.length, 'projection should reduce the serialized tool result');
});
