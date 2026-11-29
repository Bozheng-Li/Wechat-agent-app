import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readEvaluationSettings } from '../hana-methods/run.mjs';
import { CredentialStore } from '../../backend/platform/credentials.mjs';
import { ModelProviders } from '../../backend/platform/providers.mjs';
import { ModelClient } from '../../modules/agent/model-client.mjs';
import { buildWechatPrompt, identityData, memoryContext, messageWithHistory } from '../../prompts/reply/compose.mjs';
import { conversationInputMessages } from '../../modules/agent/conversation-input.mjs';
import { replyClock } from '../../prompts/shared/time.mjs';
import { publicText } from '../../backend/wechat/ai/public-output.ts';
import { RequestProjector, estimateRequest } from './projector.mjs';
import { EvidenceProjector } from './evidence-projector.mjs';
import { ScopedEvidenceProjector } from './scope-projector.mjs';

const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const arg = (name, fallback) => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3) ?? fallback;
const failure = error => ({ code: error.code || error.name, message: String(error.message).slice(0, 500) });
const toolsJSON = tools => tools.map(({ name, description, parameters }) => ({ name, description, parameters }));
const appendResult = (messages, id, name, result) => messages.push({ role: 'assistant', content: '读取本任务冻结的只读资料快照。',
  tool_calls: [{ id, type: 'function', function: { name, arguments: '{}' } }] },
  { role: 'tool', tool_call_id: id, content: JSON.stringify(result) });

function snapshot(settings, item, projector) {
  const reader = projector.readerTool();
  const tools = [reader];
  const clock = replyClock({ now: item.clock, timeZone: 'Asia/Shanghai' });
  const system = buildWechatPrompt({ group: true, mode: 'nickname', persona: settings.persona,
    identityMarkdown: settings.identityMarkdown, promptStrategy: settings.modelConfig.promptStrategy || 'legacy',
    capabilities: tools, memoryAvailable: false, requestText: item.text, history: item.history, speaker: item.speaker,
    clock, now: new Date(item.clock), modelConfig: { ...settings.modelConfig, webSearch: false } });
  const dialogue = conversationInputMessages({ reference: memoryContext(item.memory), history: item.history,
    speaker: item.speaker, clock, timeZone: 'Asia/Shanghai', currentIdentity: identityData(item.speaker,
      { id: 'eval-bot', nickname: settings.persona.name }, settings.persona), current: messageWithHistory(item.text, [], 'nickname') });
  const current = dialogue.pop();
  const messages = [{ role: 'system', content: system }, ...dialogue];
  item.documents.forEach((doc, index) => {
    const id = 'snapshot-doc-' + index, { ref, sha256 } = projector.registerEvidence(id, 'body', doc.body, doc.sourceId);
    appendResult(messages, id, 'read_group_snapshot', { ...doc, ref, bodySha256: sha256 });
  });
  if (item.documents.length) item.frozenReceipts.forEach((receipt, index) => appendResult(messages, 'snapshot-status-' + index, 'read_status_snapshot', receipt));
  messages.push(current);
  return { messages, tools };
}
function aggregate(rows, variants) {
  return Object.fromEntries(variants.map(variant => {
    const selected = rows.filter(row => row.variant === variant), times = selected.filter(row => !row.error).map(row => row.elapsedMs).sort((a, b) => a - b);
    const u = selected.flatMap(row => row.requests).reduce((sum, request) => {
      const usage = request.usage;
      if (!usage) return sum;
      sum.callsWithUsage++; sum.input += usage.input_tokens ?? usage.prompt_tokens ?? 0;
      sum.output += usage.output_tokens ?? usage.completion_tokens ?? 0;
      sum.cached += usage.input_tokens_details?.cached_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? 0;
      return sum;
    }, { input: 0, output: 0, cached: 0, callsWithUsage: 0 });
    return [variant, { samples: selected.length, failures: selected.filter(row => row.error).length,
      modelCalls: selected.reduce((sum, row) => sum + row.requests.length, 0), lookups: selected.reduce((sum, row) => sum + row.lookups.length, 0),
      medianMs: times.length ? (times[Math.floor((times.length - 1) / 2)] + times[Math.floor(times.length / 2)]) / 2 : null, usage: u }];
  }));
}

export async function runExperiment({ projectRoot, dataRoot, credentialRoot, outDir, decrypt, encryptionAvailable }) {
  const settings = readEvaluationSettings(dataRoot), data = JSON.parse(fs.readFileSync(path.join(outDir, 'cases.json'), 'utf8'));
  const credentials = new CredentialStore(credentialRoot, { isAvailable: encryptionAvailable, decrypt });
  const providers = new ModelProviders(credentialRoot, credentials), selection = settings.selection || providers.defaultSelection();
  const connection = await providers.selectionRequest(selection), client = new ModelClient(providers);
  const repeats = Number(arg('repeats', '2')), maxCalls = Number(arg('max-calls', '96'));
  const windowTokens = Number(arg('budget', '14000')), outputReserve = 2048;
  if (![1, 2, 3].includes(repeats) || !Number.isSafeInteger(maxCalls) || maxCalls < 1 || maxCalls > 150 || !Number.isSafeInteger(windowTokens) || windowTokens < 6000 || windowTokens > 32000)
    throw new Error('试验参数无效');
  const projectionVersion = arg('projector', 'reference-v1');
  if (!['reference-v1', 'evidence-v2', 'scoped-v3'].includes(projectionVersion)) throw new Error('压缩版本无效');
  const makeProjector = (item, variant = 'B') => {
    const options = { windowTokens, outputReserve, keepRecent: 2,
      contracts: { read_group_snapshot: { effect: 'read', omitFields: ['body'] } }, scope: item.id };
    if (variant === 'A') return new RequestProjector(options);
    if (projectionVersion === 'scoped-v3' && variant === 'V2') return new EvidenceProjector({ ...options, taskText: item.text });
    if (projectionVersion === 'scoped-v3' || projectionVersion === 'evidence-v2') return new (projectionVersion === 'scoped-v3' ? ScopedEvidenceProjector : EvidenceProjector)({ ...options, taskText: item.text });
    return new RequestProjector(options);
  };
  const variants = projectionVersion === 'scoped-v3' ? ['A', 'V2', 'B'] : ['A', 'B'];
  const report = { version: 1, startedAt: new Date().toISOString(), completed: false,
    model: selection, apiFormat: connection.provider.apiFormat, controls: {
      repeats, projectionVersion, experimentalWindowEstimate: windowTokens, outputReserve, maxModelCalls: maxCalls, maxRounds: 6,
      actualProviderContextWindow: 'unknown; experimental trigger is not a claimed provider hard limit',
      personaModeSaved: settings.persona.personaMode || 'standard', evaluationMode: 'same single-pass snapshot continuation for both arms',
      promptStrategy: settings.modelConfig.promptStrategy || 'legacy', temperature: settings.modelConfig.temperature ?? null,
      toolsIdentical: true, authoredPersonaAndIdentityIdentical: true, snapshotInputsIdentical: true,
      sameFrozenHumanMessagesAndRoleCards: true, realWechatSends: 0, realWrites: 0,
      initialToolRounds: 'prebuilt read-only replay, not model-generated', treatment: projectionVersion === 'scoped-v3'
        ? 'B retains bounded evidence from this text snapshot, scopes negative claims, links only forward same-author/topic corrections, and paginates query results; no method template'
        : projectionVersion === 'evidence-v2'
          ? 'B retains query-relevant complete source messages and nearby qualifications, substitutes remaining read bodies; no method template'
          : 'B only substitutes recoverable read bodies in request copies; no method template appended',
      credentialSource: 'current App only, no fallback' },
    fingerprints: { cases: hash(fs.readFileSync(path.join(outDir, 'cases.json'))), persona: hash(settings.persona), identity: hash(settings.identityMarkdown || '') },
    cases: data.cases.map(({ id, title, sourceKind, expected, documents }) => ({ id, title, sourceKind, expected,
      documentChars: documents.reduce((sum, doc) => sum + doc.body.length, 0), documentRows: documents.reduce((sum, doc) => sum + doc.rowCount, 0) })), rows: [] };
  const output = path.join(outDir, 'results.json');
  const providerFile = path.join(credentialRoot, 'providers.json'); settings.files.set(providerFile, hash(fs.readFileSync(providerFile)));
  let actualCalls = 0, halted = false;
  const persist = () => { report.summary = aggregate(report.rows, variants); fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); };
  for (const item of data.cases) {
    const preflight = {};
    for (const variant of variants) {
      const p = makeProjector(item, variant), base = snapshot(settings, item, p), projected = variant === 'A'
        ? { metrics: { rawEstimate: estimateRequest(base), unchanged: true } }
        : p.prepare({ ...base, maxTokens: outputReserve });
      preflight[variant] = { rawEstimate: estimateRequest(base), projection: projected.metrics,
        memoryChars: item.memory.length, toolsHash: hash(toolsJSON(base.tools)), initialHash: hash(base.messages) };
    }
    item.preflight = preflight;
  }
  fs.writeFileSync(path.join(outDir, 'preflight.json'), JSON.stringify(data.cases.map(({ id, preflight }) => ({ id, ...preflight })), null, 2) + '\n');
  persist();
  console.log(JSON.stringify({ event: 'prepared', model: selection, scenes: data.cases.length, repeats, budget: windowTokens, realWechatSends: 0 }));
  if (process.argv.includes('--preflight')) { report.preflightOnly = true; persist(); return true; }
  for (let caseIndex = 0; caseIndex < data.cases.length && !halted; caseIndex++) {
    const item = data.cases[caseIndex];
    for (let repeat = 1; repeat <= repeats && !halted; repeat++) {
      const order = variants.length === 3
        ? ((caseIndex + repeat) % 3 === 0 ? ['A', 'V2', 'B'] : (caseIndex + repeat) % 3 === 1 ? ['V2', 'B', 'A'] : ['B', 'A', 'V2'])
        : ((caseIndex + repeat) % 2 ? ['A', 'B'] : ['B', 'A']);
      for (const variant of order) {
        if (halted) break;
        const p = makeProjector(item, variant), base = snapshot(settings, item, p), messages = base.messages, tools = base.tools;
        const row = { caseId: item.id, title: item.title, variant, repeat, startedAt: new Date().toISOString(),
          baseInputSha256: hash(messages), toolSchemaSha256: hash(toolsJSON(tools)), memorySha256: hash(item.memory), requests: [], lookups: [], text: '' };
        report.rows.push(row); persist();
        const started = Date.now(), signal = AbortSignal.timeout(240000), callIds = new Set();
        console.log('START ' + item.id + ' ' + variant + ' repeat=' + repeat);
        try {
          let finished = false;
          for (let round = 0; round < 6; round++) {
            signal.throwIfAborted();
            if (actualCalls >= maxCalls) { const error = new Error('试验模型请求达到上限'); error.code = 'EVAL_CALL_LIMIT'; throw error; }
            const raw = { selection, messages, tools, maxTokens: outputReserve, temperature: settings.modelConfig.temperature, signal, connection };
            const prepared = variant === 'A' ? { request: raw, metrics: { rawEstimate: estimateRequest(raw), unchanged: true } } : p.prepare(raw);
            const sent = prepared.request;
            if (hash(toolsJSON(sent.tools)) !== row.toolSchemaSha256) throw new Error('A/B工具定义不一致');
            const stable = sent.messages.filter(m => m.role !== 'tool');
            if (hash(stable) !== hash(messages.filter(m => m.role !== 'tool'))) throw new Error('压缩改变了受保护的非工具消息');
            if (sent.messages.length !== messages.length) throw new Error('压缩改变了工具往返结构');
            for (let index = 0; index < messages.length; index++) {
              const original = messages[index], projected = sent.messages[index];
              if (original.role !== 'tool') continue;
              if (!original.tool_call_id.startsWith('snapshot-doc-')) {
                if (hash(original) !== hash(projected)) throw new Error('压缩改变了回执或其他受保护工具结果');
              } else {
                const { body: originalBody, ...metadata } = JSON.parse(original.content);
                const { body: projectedBody, ...projectedMetadata } = JSON.parse(projected.content);
                if (hash(metadata) !== hash(projectedMetadata) || original.tool_call_id !== projected.tool_call_id)
                  throw new Error('压缩改变了原文来源元数据或调用ID');
              }
            }
            const request = { round: round + 1, startedAt: new Date().toISOString(), inputSha256: hash(sent.messages),
              originalInputSha256: hash(messages), wireModelInputHash: hash({ model: selection, route: connection.provider.baseURL, temperature: settings.modelConfig.temperature ?? null, messages: sent.messages, tools: toolsJSON(sent.tools), maxTokens: outputReserve }),
              messageChars: JSON.stringify(sent.messages).length, compression: prepared.metrics, toolSchemaSha256: hash(toolsJSON(sent.tools)) };
            row.requests.push(request); actualCalls++; persist();
            const at = Date.now(); let response;
            try {
              response = await client.complete(sent);
              request.usage = response.usage; request.finishReason = response.finishReason;
              request.publicText = publicText(response.message.content || '');
              request.toolCalls = (response.message.tool_calls || []).map(call => ({ id: call.id, name: call.function?.name, arguments: call.function?.arguments }));
            } finally { request.elapsedMs = Date.now() - at; persist(); }
            // Frozen v1 scale for both repeats; usage recorded, not tuned after seeing outcomes.
            const calls = response.message.tool_calls || [];
            if (calls.length) {
              if (response.finishReason !== 'tool_calls') throw new Error('不完整工具输出');
              const parsed = calls.map(call => {
                if (call.function?.name !== 'wechat_context_read' || !call.id || callIds.has(call.id)) throw new Error('请求未开放工具或重复调用ID');
                const args = JSON.parse(call.function.arguments);
                if (!args || Array.isArray(args) || Object.keys(args).some(k => !['ref', 'query', 'offset', 'limit'].includes(k))) throw new Error('回查参数无效');
                return { call, args };
              });
              messages.push(response.message);
              for (const { call, args } of parsed) {
                callIds.add(call.id); const lookup = { callId: call.id, arguments: args };
                row.lookups.push(lookup);
                const value = await tools[0].execute(args, { signal }); lookup.result = JSON.parse(value);
                messages.push({ role: 'tool', tool_call_id: call.id, content: value }); persist();
              }
            } else {
              if (response.finishReason !== 'stop') throw new Error('模型未正常完成正文');
              row.text = publicText(response.message.content || '');
              if (!row.text) throw new Error('模型没有最终正文');
              finished = true; break;
            }
          }
          if (!finished) { const error = new Error('达到6轮上限，保留全部回查记录'); error.code = 'EVAL_ROUND_LIMIT'; throw error; }
        } catch (error) { row.error = failure(error); }
        row.elapsedMs = Date.now() - started; row.finishedAt = new Date().toISOString(); persist();
        console.log('DONE ' + item.id + ' ' + variant + ' repeat=' + repeat + ' requests=' + row.requests.length + ' lookups=' + row.lookups.length + ' ms=' + row.elapsedMs + (row.error ? ' error=' + row.error.code : ''));
        if (row.error && ['MODEL_HTTP', 'MODEL_CONNECT_FAILED', 'EVAL_CALL_LIMIT'].includes(row.error.code)) { halted = true; report.halted = row.error; break; }
      }
    }
  }
  report.finishedAt = new Date().toISOString(); report.totalModelCalls = actualCalls;
  report.completed = !halted && report.rows.length === data.cases.length * repeats * variants.length && report.rows.every(row => row.finishedAt);
  report.configurationFilesUnchanged = [...settings.files].every(([file, digest]) => hash(fs.readFileSync(file)) === digest);
  report.frozenSourceFilesUnchanged = data.files.every(({ localFile, sha256 }) => hash(fs.readFileSync(localFile)) === sha256);
  const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'source-manifest.json'), 'utf8'));
  report.codeFilesUnchanged = Object.entries(manifest.sourceFiles).every(([file, digest]) => hash(fs.readFileSync(path.join(projectRoot, file))) === digest);
  persist(); console.log(JSON.stringify({ event: 'finished', completed: report.completed, actualCalls,
    configUnchanged: report.configurationFilesUnchanged, sourceDataUnchanged: report.frozenSourceFilesUnchanged, codeUnchanged: report.codeFilesUnchanged, summary: report.summary }));
  return report.completed && report.configurationFilesUnchanged && report.codeFilesUnchanged;
}
