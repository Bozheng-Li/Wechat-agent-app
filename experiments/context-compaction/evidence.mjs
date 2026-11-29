const han = /^\p{Script=Han}+$/u;
const stop = new Set(('小胖 微信 助手 刚才 已经 读取 群聊 资料 原文 原话 信息 内容 里面 这里 那里 找出 告诉 给我 帮我 一下 一句 一段 汇总 总结 结合 只要 只说 只看 只读 需要 什么 怎么 怎样 哪些 哪位 多少 有没有 是否 说明 证据 直接 本次 这次 不要 不能 不用 别的 当前 先按 要求 明确 句话 过的 的话 提过 提到 说过 自己 我们 他们 其他 个人 记录 根据 结果 相关 确定 确认 还有 另外 时候 时候去').split(' '));

/** Text-only lexical retrieval; no model, expected answer, alias inference or fact generation. */
export function queryTerms(query) {
  const terms = new Map();
  for (const token of String(query).normalize('NFKC').toLocaleLowerCase().match(/[\p{Script=Han}]+|[a-z\d][a-z\d_.-]*/gu) || []) {
    if (!han.test(token)) { if (token.length >= 2) terms.set(token, 1.5); continue; }
    for (let width = 2; width <= Math.min(4, token.length); width++) for (let at = 0; at + width <= token.length; at++) {
      const term = token.slice(at, at + width);
      if (stop.has(term) || (width > 2 && [...stop].some(word => term.startsWith(word) || term.endsWith(word)))) continue;
      if (/^[的了呢吗呀啊吧着]|[的了呢吗呀啊吧着]$/u.test(term)) continue;
      terms.set(term, Math.max(terms.get(term) || 0, width / 2));
    }
  }
  return [...terms].map(([term, weight]) => ({ term, weight }));
}

/** Only trusted JSONL records with explicit author/time/text are eligible for automatic excerpts. */
export function parseSourceRecords(body) {
  const rows = []; let offset = 0;
  for (const [line, raw] of String(body).split('\n').entries()) {
    if (!raw.trim()) { offset += raw.length + 1; continue; }
    let record;
    try { record = JSON.parse(raw); } catch { return null; }
    if (!record || Array.isArray(record) || typeof record.text !== 'string' || typeof record.speaker !== 'string' ||
      (record.speakerId != null && typeof record.speakerId !== 'string') || !Number.isFinite(record.time)) return null;
    rows.push({ line: line + 1, offset, endOffset: offset + raw.length, raw, record });
    offset += raw.length + 1;
  }
  return rows.length ? rows : null;
}

const temporal = text => /不是|更正|改成|改为|取消|作废|纠正|说错|没答应|未确定|不确定|尚未|不知道|别定|没决定|只是想法|还没/u.test(text);
const validSpeakerId = value => typeof value === 'string' && value.trim().length > 0;

/** Whole source messages in original order, with nearby turns; omission is always explicit. */
export function selectEvidence(body, query, { maxChars = 6500, maxSeeds = 8, before = 2, after = 5, neighborAgeMs = 30 * 60 * 1000 } = {}) {
  if (!Number.isSafeInteger(maxChars) || maxChars < 500 || maxChars > 20000 || !Number.isSafeInteger(maxSeeds) || maxSeeds < 1 || maxSeeds > 20)
    throw new Error('证据预算无效');
  const rows = parseSourceRecords(body);
  if (!rows) return { available: false, reason: 'not-source-jsonl', excerpts: [], omitted: true };
  const primaryQuery = String(query).split(/另外|此外|同时还有|还有一件/u)[0].normalize('NFKC').toLocaleLowerCase();
  const terms = queryTerms(query).map(item => ({ ...item, weight: item.weight * (primaryQuery.includes(item.term) ? 2 : 1) }));
  const texts = rows.map(row => row.record.text.normalize('NFKC').toLocaleLowerCase());
  const df = new Map(terms.map(({ term }) => [term, texts.filter(text => text.includes(term)).length]));
  const ranked = rows.map((row, index) => {
    const hits = terms.filter(({ term }) => df.get(term) > 0 && texts[index].includes(term));
    const score = hits.reduce((sum, { term, weight }) => sum + weight * Math.log(1 + rows.length / df.get(term)), 0);
    return { index, score, matchedTerms: hits.map(hit => hit.term) };
  }).filter(row => row.score > 0).sort((a, b) => b.score - a.score || rows[b.index].record.time - rows[a.index].record.time || b.index - a.index);
  if (!ranked.length) return { available: true, excerpts: [], matchedTerms: [], totalRecords: rows.length,
    omitted: true, noLexicalMatch: true, guidance: '词面未匹配，不表示原文没有答案；可用更具体的词回查。' };
  const picked = new Map(); let used = 0;
  const size = row => JSON.stringify({ line: row.line, offset: row.offset, endOffset: row.endOffset, selection: 'nearby-qualification', record: row.record }).length + 1;
  const admit = (index, role) => {
    if (index < 0 || index >= rows.length) return;
    if (picked.has(index)) { if (role === 'nearby-qualification') picked.set(index, role); return; }
    const n = size(rows[index]); if (used + n > maxChars) return;
    picked.set(index, role); used += n;
  };
  const seeds = ranked.slice(0, maxSeeds);
  // Anchor hits first, before spending the rest on surrounding chatter.
  for (const seed of seeds) admit(seed.index, 'query-hit');
  // Corrections/denials from an anchored author near that topic outrank unrelated neighboring turns.
  for (const seed of seeds) for (let i = Math.max(0, seed.index - 12); i <= Math.min(rows.length - 1, seed.index + 12); i++) {
    if (validSpeakerId(rows[seed.index].record.speakerId) && validSpeakerId(rows[i].record.speakerId) &&
      rows[i].record.speakerId === rows[seed.index].record.speakerId &&
      Math.abs(rows[i].record.time - rows[seed.index].record.time) <= neighborAgeMs && temporal(rows[i].record.text)) admit(i, 'nearby-qualification');
  }
  for (const seed of seeds) for (let distance = 1; distance <= Math.max(before, after); distance++) {
    for (const i of [distance <= after ? seed.index + distance : -1, distance <= before ? seed.index - distance : -1])
      if (i >= 0 && i < rows.length && Math.abs(rows[i].record.time - rows[seed.index].record.time) <= neighborAgeMs) admit(i, 'neighbor');
  }
  const result = { available: true, excerpts: [...picked.keys()].sort((a, b) => a - b).map(index => ({
    line: rows[index].line, offset: rows[index].offset, endOffset: rows[index].endOffset,
    selection: picked.get(index), record: rows[index].record })),
    matchedTerms: [...new Set(seeds.flatMap(seed => seed.matchedTerms))].sort((a, b) => b.length - a.length).slice(0, 16),
    totalRecords: rows.length, includedRecords: picked.size, omitted: picked.size < rows.length,
    guidance: '按当前问题选取的完整来源消息及邻近限定，保持原顺序；不是生成的结论，也不是全量记录。有足够依据就回答，仅缺关键证据才回查；省略不表示不存在。' };
  while (JSON.stringify(result).length > maxChars && result.excerpts.length) {
    let removeAt = result.excerpts.findLastIndex(row => row.selection === 'neighbor');
    if (removeAt < 0) {
      const queryHits = result.excerpts.map((row, index) => ({ row, index })).filter(({ row }) => row.selection === 'query-hit');
      if (queryHits.length) removeAt = queryHits.sort((a, b) =>
        (ranked.find(hit => rows[hit.index].line === a.row.line)?.score ?? 0) - (ranked.find(hit => rows[hit.index].line === b.row.line)?.score ?? 0) ||
        a.row.record.time - b.row.record.time)[0].index;
      else removeAt = 0;
    }
    result.excerpts.splice(removeAt, 1); result.includedRecords = result.excerpts.length; result.omitted = true;
  }
  if (!result.excerpts.length) result.guidance = '本次预算未容纳完整命中消息，不能据此判断没有资料；请按ref回查。';
  return result;
}

export function readSourceMessages(body, { query, offset = 0, limit = 1600 }) {
  if (query !== undefined) {
    const evidence = selectEvidence(body, query, { maxChars: Math.max(500, limit), maxSeeds: 5, before: 1, after: 3 });
    return evidence.available ? { sourceRecords: true, query, ...evidence } : null;
  }
  const rows = parseSourceRecords(body); if (!rows) return null;
  const start = rows.findIndex(row => row.endOffset > offset);
  if (start < 0) return { sourceRecords: true, excerpts: [], nextOffset: null, totalChars: body.length, omitted: true };
  const selected = []; let used = 0;
  for (let index = start; index < rows.length; index++) {
    const row = rows[index], n = row.raw.length + 1;
    if (selected.length && used + n > limit) break;
    // Return a complete source record when it fits the tool hard limit; otherwise let exact text paging handle it.
    if (n > 4000) return null;
    selected.push({ line: row.line, offset: row.offset, endOffset: row.endOffset, record: row.record }); used += n;
    if (used >= limit) break;
  }
  const last = selected.at(-1), nextOffset = rows.some(row => row.offset > last.offset) ? last.endOffset + 1 : null;
  return { sourceRecords: true, excerpts: selected, offset: rows[start].offset, nextOffset, totalChars: body.length,
    omitted: offset > 0 || nextOffset !== null, guidance: '返回完整来源消息，可能比请求的字符数略长；人物与时间随原文保留。' };
}
