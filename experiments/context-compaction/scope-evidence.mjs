import { parseSourceRecords, queryTerms } from './evidence.mjs';

// Related words only help retrieve original records; they never generate facts.
const relatedTerms = [
  ['费用', '花费', '金额', '多少钱', '价格', '收费', '价钱', '预算', '开支', '报名费', '年费'],
  ['时间', '何时', '什么时候', '几点', '日期', '几号', '截止', '期限'],
  ['称呼', '叫我', '昵称', '名字'],
  ['饮食', '忌口', '过敏', '不能吃', '不吃'],
  ['参加', '报名', '出席', '到场', '同行'],
  ['地点', '地址', '在哪里', '哪儿', '位置'],
];
const normalize = value => String(value).normalize('NFKC').toLocaleLowerCase();
const validAuthor = record => typeof record.speakerId === 'string' && record.speakerId.trim().length > 0;
const revisionSignal = text => /更正|改成|改为|作废|取消|纠正|说错|更新|现在(?:是|按|只)|最终|以.{0,12}为准|不是.{0,30}而是/u.test(text);
const later = (row, anchor) => row.line > anchor.line && row.record.time >= anchor.record.time;
const topicOf = row => typeof row.record.topicId === 'string' && row.record.topicId.trim() ? row.record.topicId : null;
const genericWords = relatedTerms.flat();
export const SOURCE_COVERAGE_NOTE = '范围仅为本次读到的文字快照，不代表完整群聊或全体成员。摘录保留原话；未选中、未匹配或未收录不等于没有说过。缺少确认只能说“本次提供资料中未见确认”，不能推出全群无人、从未发生或已全部确定。';

export function expandRetrievalQuery(query) {
  const text = normalize(query), additions = [];
  for (const group of relatedTerms) if (group.some(term => text.includes(term))) additions.push(...group.filter(term => !text.includes(term)));
  return { query: String(query), additions: [...new Set(additions)] };
}

const stopFragments = new Set(['现在', '还有一个', '这个', '那个', '什么', '怎么', '哪个', '哪些', '是不', '不是', '可以', '要不要', '还没', '已经', '一起', '自己', '他们', '我们']);
/** 3-4 character Han runs that name the specific subject, not generic task wording. */
function subjectFragments(text, names) {
  const fragments = new Map();
  const clean = String(text);
  for (const token of clean.match(/[\p{Script=Han}]{2,}/gu) || []) {
    for (let width = 3; width <= 4; width++) for (let at = 0; at + width <= token.length; at++) {
      const fragment = token.slice(at, at + width);
      if (stopFragments.has(fragment) || genericWords.some(word => word.includes(fragment))) continue;
      if ([...names].some(name => name.includes(fragment) || fragment.includes(name))) continue;
      if (/^[的了呢吗呀啊吧着]|[的了呢吗呀啊吧着]$/u.test(fragment)) continue;
      fragments.set(fragment, width);
    }
  }
  return [...fragments.keys()];
}

/**
 * Bounded original records, stable authors and forward-only revision links.
 * Linked recall follows people and named subjects already present in a seed record,
 * so a reply that does not repeat the question's words can still be found.
 */
export function selectScopedEvidence(body, query, { maxChars = 6500, offset = 0, chronological = false } = {}) {
  if (!Number.isSafeInteger(maxChars) || maxChars < 800 || maxChars > 12000 || !Number.isSafeInteger(offset) || offset < 0 || offset > body.length)
    throw new Error('证据预算或起始位置无效');
  const rows = parseSourceRecords(body), expansion = expandRetrievalQuery(query);
  if (!rows) return { available: false, excerpts: [], omitted: true, reason: 'not-source-jsonl' };
  const terms = queryTerms(query), texts = rows.map(row => normalize(row.record.text));
  const topicTerms = terms.filter(({ term }) => !genericWords.some(word => word.includes(term)));
  const df = new Map(terms.map(({ term }) => [term, texts.filter(text => text.includes(term)).length]));
  let ranked = rows.map((row, index) => {
    const hits = terms.filter(({ term }) => texts[index].includes(term));
    const topicHits = topicTerms.filter(({ term }) => texts[index].includes(term));
    const relatedHits = expansion.additions.filter(term => texts[index].includes(term));
    const score = hits.reduce((sum, { term, weight }) => sum + weight * Math.log(1 + rows.length / Math.max(1, df.get(term))), 0);
    return { row, index, score: score + relatedHits.length * 0.05, direct: hits.length > 0, topic: topicHits.length > 0 };
  }).filter(hit => hit.row.endOffset > offset && (hit.direct || hit.score > 0));
  // Generic fee/date words must not crowd out the original subject.
  if (ranked.some(hit => hit.topic)) ranked = ranked.filter(hit => hit.topic);
  ranked.sort((a, b) => chronological ? a.row.offset - b.row.offset : Number(b.direct) - Number(a.direct) || b.score - a.score || b.row.record.time - a.row.record.time || b.row.line - a.row.line);
  const selected = new Map(), links = [], parents = new Map();
  const root = line => { let at = line; while (parents.get(at) !== at) at = parents.get(at); return at; };
  const add = (row, selection, priority, score = 0) => {
    const old = selected.get(row.line);
    if (!old || priority > old.priority) selected.set(row.line, { row, selection, priority, score: Math.max(score, old?.score ?? 0) });
    if (!parents.has(row.line)) parents.set(row.line, row.line);
  };
  const seeds = ranked.slice(0, 8);
  for (const seed of seeds) add(seed.row, 'query-hit', 2, seed.score);
  for (const seed of seeds) {
    if (!validAuthor(seed.row.record)) continue;
    const anchors = topicTerms.filter(({ term }) => texts[seed.index].includes(term) && df.get(term) <= Math.max(2, rows.length * 0.25)).map(({ term }) => term);
    for (const [index, row] of rows.entries()) {
      if (!validAuthor(row.record) || row.record.speakerId !== seed.row.record.speakerId || !later(row, seed.row) || !revisionSignal(row.record.text)) continue;
      const aTopic = topicOf(seed.row), bTopic = topicOf(row);
      if (aTopic && bTopic && aTopic !== bTopic) continue;
      const sameTopic = aTopic && aTopic === bTopic;
      const shared = anchors.filter(term => texts[index].includes(term));
      const sharedTopic = shared.some(term => term.length >= 3) || shared.some(a => shared.some(b => a !== b && !a.includes(b) && !b.includes(a)));
      const localReference = Math.abs(index - seed.index) <= 12 && row.record.time - seed.row.record.time <= 30 * 60_000 && /刚才|这条|上一条|前面那条|之前那条/u.test(row.record.text);
      if (!sameTopic && !sharedTopic && !localReference) continue;
      add(row, 'same-author-topic-revision', 3, seed.score);
      parents.set(root(row.line), root(seed.row.line));
      if (!links.some(link => link.line === row.line && link.relatedLine === seed.row.line)) links.push({ line: row.line, relatedLine: seed.row.line,
        match: sameTopic ? 'explicit-topic-id' : sharedTopic ? 'shared-task-terms' : 'nearby-explicit-reference' });
    }
  }
  // Follow named people and subjects from anchored seeds. A rejection such as
  // "接电线我看到了但不能接" shares the subject but not the question's wording.
  const names = new Set(rows.map(row => row.record.speaker).filter(name => typeof name === 'string' && name.trim().length >= 2));
  const allTexts = rows.map(row => normalize(row.record.text));
  const linkedLines = new Set();
  let linkedCount = 0;
  for (const seed of seeds) {
    if (linkedCount >= 24) break;
    const seedText = normalize(seed.row.record.text);
    const people = [...names].filter(name => name !== seed.row.record.speaker && seedText.includes(normalize(name)));
    const subjects = subjectFragments(seed.row.record.text, names)
      .map(fragment => ({ fragment, df: allTexts.filter(text => text.includes(normalize(fragment))).length }))
      .filter(({ df }) => df >= 2 && df <= Math.max(3, rows.length * 0.2))
      .sort((a, b) => a.df - b.df || b.fragment.length - a.fragment.length)
      .slice(0, 6);
    if (!subjects.length) continue;
    for (const [index, row] of rows.entries()) {
      if (linkedCount >= 24 || row.endOffset <= offset || row.line === seed.row.line || selected.has(row.line)) continue;
      const text = allTexts[index];
      const subjectHit = subjects.filter(({ fragment }) => text.includes(normalize(fragment)));
      if (!subjectHit.length) continue;
      // Either the author is someone the seed names, or the record cites that
      // person while discussing the same subject. Both stay verbatim.
      const personHit = people.some(name => row.record.speaker === name || text.includes(normalize(name)));
      if (!personHit) continue;
      add(row, 'linked-entity', 1, seed.score);
      linkedLines.add(row.line);
      linkedCount++;
    }
  }
  for (const seed of seeds) for (let index = Math.max(0, seed.index - 2); index <= Math.min(rows.length - 1, seed.index + 5); index++) {
    const row = rows[index];
    if (row.endOffset > offset && Math.abs(row.record.time - seed.row.record.time) <= 30 * 60_000) add(row, 'neighbor', 0);
  }
  const scope = { kind: 'read-text-snapshot-only', records: rows.length,
    firstTime: rows.reduce((value, row) => Math.min(value, row.record.time), Infinity),
    lastTime: rows.reduce((value, row) => Math.max(value, row.record.time), -Infinity),
    completeConversation: false, unknownAuthors: rows.some(row => !validAuthor(row.record)) };
  const groups = new Map();
  for (const value of selected.values()) {
    const key = root(value.row.line); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(value);
  }
  const units = [...groups.values()];
  units.sort((a, b) => chronological ? Math.min(...a.map(item => item.row.offset)) - Math.min(...b.map(item => item.row.offset)) :
    Math.max(...b.map(item => item.priority)) - Math.max(...a.map(item => item.priority)) ||
    Math.max(...b.map(item => item.score)) - Math.max(...a.map(item => item.score)) ||
    Math.max(...b.map(item => item.row.record.time)) - Math.max(...a.map(item => item.row.record.time)));
  const result = { available: true, excerpts: [], scope, coverage: ranked.length ? 'no-excerpt-within-budget' : 'no-lexical-match',
    includedRecords: 0, omitted: true, lookupUsedRelatedWording: expansion.additions.length > 0, revisionCandidates: [], guidance: SOURCE_COVERAGE_NOTE };
  const admitted = new Map();
  const refresh = () => {
    result.excerpts = [...admitted.values()].sort((a, b) => a.row.line - b.row.line).map(({ row, selection }) => ({ line: row.line, offset: row.offset, endOffset: row.endOffset, selection, record: row.record }));
    result.revisionCandidates = links.filter(link => admitted.has(link.line) && admitted.has(link.relatedLine));
    result.includedRecords = admitted.size; result.omitted = admitted.size < rows.length;
    result.coverage = admitted.size ? 'selected-original-records' : ranked.length ? 'no-excerpt-within-budget' : 'no-lexical-match';
  };
  // An anchor and its related corrections are one indivisible budget unit.
  for (const unit of units) {
    for (const value of unit) admitted.set(value.row.line, value);
    refresh();
    if (JSON.stringify(result).length > maxChars) { for (const value of unit) admitted.delete(value.row.line); refresh(); }
  }
  if (chronological) {
    // Paginate over every recall candidate, including records reached through a
    // named person/subject, so a small page still has a truthful next position.
    const candidateLines = new Set([...ranked.map(hit => hit.row.line), ...linkedLines]);
    const remaining = () => rows.filter(row => candidateLines.has(row.line) && !admitted.has(row.line) && row.offset > offset);
    result.offset = offset;
    result.revisionCandidates = links.filter(link => admitted.has(link.line) && admitted.has(link.relatedLine));
    const sync = () => {
      const pending = remaining();
      result.nextOffset = pending.length ? pending[0].offset : null;
      result.unreturnedMatches = pending.length;
    };
    sync();
    while (JSON.stringify(result).length > maxChars && result.excerpts.length) {
      const removed = units.findLast(unit => unit.some(item => admitted.has(item.row.line)));
      for (const item of removed) admitted.delete(item.row.line);
      refresh(); sync();
    }
  }
  if (chronological && ranked.length && (!result.excerpts.some(row => row.selection !== 'neighbor') ||
    (result.unreturnedMatches > 0 && result.nextOffset === null))) {
    // A whole revision group or oversized hit cannot fit. Do not claim that a
    // neighbor is a match or that retrieval has exhausted the source.
    result.requiresRawPaging = true;
    result.coverage = 'matching-record-group-exceeds-budget';
    result.excerpts = []; result.includedRecords = 0; result.revisionCandidates = [];
    result.omitted = true;
  }
  if (chronological) {
    // Never report a match with no quoted record or no forward position.
    result.matched = result.excerpts.length > 0;
    if (!result.matched && result.unreturnedMatches > 0 && result.nextOffset === null)
      result.guidance = '本次小页未能容纳任何完整命中，请改用offset按原文分页；这不表示资料中没有答案。' + SOURCE_COVERAGE_NOTE;
  }
  return result;
}
