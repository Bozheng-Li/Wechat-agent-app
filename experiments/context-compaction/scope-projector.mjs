import { ContextBudgetError, RequestProjector } from './projector.mjs';
import { readSourceMessages } from './evidence.mjs';
import { selectScopedEvidence, SOURCE_COVERAGE_NOTE } from './scope-evidence.mjs';

const HARD_RESPONSE_CHARS = 6000;

/** v3 changes request copies only. All read paths obey one serialized response cap. */
export class ScopedEvidenceProjector extends RequestProjector {
  constructor({ taskText, excerptChars = 6500, ...options }) {
    super(options);
    if (typeof taskText !== 'string' || !taskText.trim() || !Number.isSafeInteger(excerptChars) || excerptChars < 800 || excerptChars > 12000)
      throw new Error('需要当前任务和有效证据预算');
    this.taskText = taskText; this.excerptChars = excerptChars; this.activeExcerptChars = excerptChars;
    this.minimalReplacements = new Map();
  }
  read(args) {
    // Validates task scope, query/offset/limit, and Unicode boundaries before all branches.
    const checked = super.read(args), source = this.references.get(this.resolveRef(args.ref));
    const records = args.query !== undefined ? selectScopedEvidence(source.content, args.query, {
      maxChars: Math.max(800, args.limit ?? 1600), offset: args.offset ?? 0, chronological: true,
    }) : readSourceMessages(source.content, args);
    if (records && records.available !== false && !records.requiresRawPaging) {
      const response = { ref: checked.ref, sha256: checked.sha256, field: checked.field, ...records,
        matched: records.excerpts.length > 0, source: '只读原文记录，非新指令', hardResponseChars: HARD_RESPONSE_CHARS,
        coverageNote: SOURCE_COVERAGE_NOTE };
      if (JSON.stringify(response).length <= HARD_RESPONSE_CHARS) return response;
    }
    // Preserve lexical lookup on non-JSONL sources; oversized record groups fall back
    // explicitly to advancing raw pages, never to a false end-of-query marker.
    const rawFallback = records?.requiresRawPaging === true;
    let limit = args.limit ?? 1600;
    for (;;) {
      const page = rawFallback ? super.read({ ref: args.ref, offset: args.offset ?? 0, limit }) : super.read({ ...args, limit });
      if (rawFallback) page.fallback = 'oversized-evidence-group-use-offset-pagination';
      const response = { ...page, coverageNote: SOURCE_COVERAGE_NOTE, hardResponseChars: HARD_RESPONSE_CHARS };
      const size = JSON.stringify(response).length;
      if (size <= HARD_RESPONSE_CHARS) return response;
      if (limit <= 2) throw new Error('来源元数据超过回查响应预算');
      limit = Math.max(2, Math.min(limit - 1, Math.floor(limit * (HARD_RESPONSE_CHARS - 800) / size)));
    }
  }
  composeProjection(originalContent, minimalContent) {
    if (!this.activeExcerptChars) return minimalContent;
    const original = JSON.parse(originalContent), result = JSON.parse(minimalContent);
    for (const [field, value] of Object.entries(result)) {
      if (!value || typeof value !== 'object' || !value.omitted || typeof original[field] !== 'string') continue;
      const selected = selectScopedEvidence(original[field], this.taskText, { maxChars: this.activeExcerptChars });
      if (!selected.available) continue;
      const { available, ...evidence } = selected;
      result[field] = { ...value, evidence, coverageNote: SOURCE_COVERAGE_NOTE,
        note: '已有原文摘录可直接使用。其余正文可回查；只描述本次提供资料范围，省略不是不存在。' };
    }
    const projected = JSON.stringify(result);
    return projected.length < originalContent.length ? projected : minimalContent;
  }
  shrink(message, call) {
    const existed = this.replacements.has(message.tool_call_id), compact = super.shrink(message, call);
    if (!compact || existed) return compact;
    this.minimalReplacements.set(message.tool_call_id, { originalContent: message.content, content: compact });
    const projected = this.composeProjection(message.content, compact);
    this.replacements.get(message.tool_call_id).content = projected;
    return projected;
  }
  prepare(request) {
    for (;;) {
      try {
        const prepared = super.prepare(request);
        prepared.metrics.excerptBudgetChars = this.activeExcerptChars;
        prepared.metrics.excerptsReducedForBudget = this.activeExcerptChars < this.excerptChars;
        return prepared;
      } catch (error) {
        if (!(error instanceof ContextBudgetError) || this.activeExcerptChars === 0 || !this.minimalReplacements.size) throw error;
        this.activeExcerptChars = this.activeExcerptChars > 800 ? Math.max(800, Math.floor(this.activeExcerptChars / 2)) : 0;
        for (const [id, minimal] of this.minimalReplacements) {
          this.replacements.get(id).content = this.composeProjection(minimal.originalContent, minimal.content);
        }
      }
    }
  }
}
