import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parse as parseYAML } from 'yaml';
import { CredentialStore } from '../../backend/platform/credentials.mjs';
import { ModelProviders } from '../../backend/platform/providers.mjs';
import { AppAgentRunner } from '../../modules/agent/runner.mjs';
import { ModelClient } from '../../modules/agent/model-client.mjs';
import { publicText } from '../../backend/wechat/ai/public-output.ts';
import { readMethodTemplate, withMethodTemplate } from './template.mjs';

const sha = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const arg = (name, fallback) => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3) ?? fallback;
const sanitizeError = error => ({ code: error.code || error.name || 'ERROR', message: String(error.message || '操作失败').slice(0, 500) });

/** No store/runtime constructors, pending migration, owner lock, account files or chat archives. */
export function readEvaluationSettings(dataRoot) {
  const files = new Map();
  function bytes(file) {
    const value = fs.readFileSync(file);
    if (value.length > 16 * 1024 * 1024) throw new Error('评测配置文件过大');
    files.set(file, sha(value));
    return value;
  }
  const raw = parseYAML(bytes(path.join(dataRoot, 'config.yaml')).toString('utf8'));
  if (!object(raw)) throw new Error('现有 App 配置无效');
  function promptFile(relative) {
    if (typeof relative !== 'string' || !relative.startsWith('prompts/') || !relative.endsWith('.md')) throw new Error('提示词引用不是受管理的 Markdown');
    const full = path.resolve(dataRoot, relative), rel = path.relative(dataRoot, full);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('提示词引用超出数据目录');
    const real = fs.realpathSync(full), realRel = path.relative(fs.realpathSync(dataRoot), real);
    if (realRel.startsWith('..') || path.isAbsolute(realRel)) throw new Error('提示词链接超出数据目录');
    return bytes(full).toString('utf8').replace(/^\uFEFF/u, '');
  }
  const active = raw.personas?.find(entry => entry.id === raw.activePersonaId) ?? raw.personas?.[0];
  const persona = structuredClone(active?.persona ?? raw.persona);
  if (!object(persona)) throw new Error('现有 App 缺少人设');
  for (const field of ['prompt', 'background', 'personality', 'style']) if (persona[field + 'File']) {
    persona[field] = promptFile(persona[field + 'File']);
    delete persona[field + 'File'];
  }
  const identityMarkdown = raw.prompts?.identity ? promptFile(raw.prompts.identity) : undefined;
  return { selection: structuredClone(raw.modelChoice), persona, identityMarkdown,
    modelConfig: { ...structuredClone(raw.modelConfig), webSearch: false }, timeZone: 'Asia/Shanghai', files };
}

function schemaErrors(schema, value, at = '$') {
  const errors = [];
  if (schema.enum && !schema.enum.some(item => JSON.stringify(item) === JSON.stringify(value))) errors.push(at + ': enum');
  if (schema.type === 'object') {
    if (!object(value)) return [...errors, at + ': object required'];
    for (const key of schema.required || []) if (!Object.hasOwn(value, key)) errors.push(at + '.' + key + ': required');
    for (const [key, child] of Object.entries(value)) {
      if (schema.properties?.[key]) errors.push(...schemaErrors(schema.properties[key], child, at + '.' + key));
      else if (schema.additionalProperties === false) errors.push(at + '.' + key + ': unexpected');
    }
  } else if (schema.type === 'array') {
    if (!Array.isArray(value)) return [...errors, at + ': array required'];
    if (schema.items) value.forEach((item, index) => errors.push(...schemaErrors(schema.items, item, at + '[' + index + ']')));
  } else if (schema.type === 'string' && typeof value !== 'string') errors.push(at + ': string required');
  else if (schema.type === 'boolean' && typeof value !== 'boolean') errors.push(at + ': boolean required');
  else if (schema.type === 'integer' && !Number.isSafeInteger(value)) errors.push(at + ': integer required');
  else if (schema.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) errors.push(at + ': number required');
  return errors;
}
function mockTools(item, row) {
  return (item.toolFixtures || []).map(fixture => ({
    name: fixture.name, description: fixture.description, parameters: fixture.parameters,
    execute: async (args, execution) => {
      execution.signal.throwIfAborted();
      const prior = row.tools.filter(call => call.name === fixture.name).length;
      const violations = schemaErrors(fixture.parameters, args);
      if (prior >= fixture.responses.length) violations.push('fixture_exhausted');
      const call = { name: fixture.name, arguments: structuredClone(args), responseIndex: prior,
        violations, sideEffects: 'none; in-memory fixture only' };
      row.tools.push(call);
      if (violations.length) { const error = new Error('工具夹具违规：' + violations.join(', ')); error.code = 'EVAL_TOOL_INVALID'; throw error; }
      const response = structuredClone(fixture.responses[prior]);
      call.result = response;
      return JSON.stringify(response);
    },
  }));
}

function stripPrivateResult(result) {
  return { text: publicText(result.message?.content ?? ''), finishReason: result.finishReason,
    usage: result.usage, toolCalls: (result.message?.tool_calls || []).map(call => ({ name: call.function?.name,
      arguments: call.function?.arguments })) };
}
function usageSum(requests) {
  let input = 0, output = 0, cached = 0, known = 0;
  for (const request of requests) {
    const u = request.usage;
    if (!u) continue;
    known++;
    input += u.input_tokens ?? u.prompt_tokens ?? 0;
    output += u.output_tokens ?? u.completion_tokens ?? 0;
    cached += u.input_tokens_details?.cached_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0;
  }
  return { input, output, cached, callsWithUsage: known };
}
function summarize(report) {
  return Object.fromEntries(['A', 'B'].map(variant => {
    const rows = report.rows.filter(row => row.variant === variant);
    const sorted = rows.filter(row => !row.error).map(row => row.elapsedMs).sort((a, b) => a - b);
    return [variant, { samples: rows.length, failures: rows.filter(row => row.error).length,
      modelCalls: rows.reduce((n, row) => n + row.requests.length, 0), toolCalls: rows.reduce((n, row) => n + row.tools.length, 0),
      medianMs: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null,
      usage: rows.reduce((total, row) => { const usage = usageSum(row.requests); for (const k of Object.keys(total)) total[k] += usage[k]; return total; },
        { input: 0, output: 0, cached: 0, callsWithUsage: 0 }) }];
  }));
}

export async function runExperiment({ projectRoot, dataRoot, credentialRoot = dataRoot, outDir, decrypt, encryptionAvailable }) {
  const settings = readEvaluationSettings(dataRoot);
  const providersPath = path.join(credentialRoot, 'providers.json');
  settings.files.set(providersPath, sha(fs.readFileSync(providersPath)));
  const credentials = new CredentialStore(credentialRoot, { isAvailable: encryptionAvailable, decrypt });
  // Construction reads and validates only; no list()/save()/remove()/credential cleanup is called.
  const providers = new ModelProviders(credentialRoot, credentials);
  const selection = settings.selection ?? providers.defaultSelection();
  if (!selection) throw new Error('当前 App 没有已配置模型');
  const provider = providers.get(selection.provider);
  const connection = await providers.selectionRequest(selection);
  const template = readMethodTemplate(path.join(projectRoot, 'experiments/hana-methods/template.md'));
  const casesPath = path.resolve(projectRoot, arg('case-file', 'experiments/hana-methods/cases.json'));
  const caseRelative = path.relative(projectRoot, casesPath);
  if (caseRelative.startsWith('..') || path.isAbsolute(caseRelative)) throw new Error('场景文件必须位于项目试验或产物目录内');
  const allCases = readJSON(casesPath).cases;
  const selectedIds = arg('cases', '').split(',').filter(Boolean);
  const phase = arg('phase', 'pilot');
  const chosen = allCases.filter(item => phase === 'all' || phase === 'pilot' ? phase === 'all' || item.split === 'calibration' : item.split === phase)
    .filter(item => !selectedIds.length || selectedIds.includes(item.id));
  if (!chosen.length) throw new Error('本轮没有选中的评测题');
  const repetitions = Number(arg('repeats', '2'));
  if (!Number.isSafeInteger(repetitions) || repetitions < 1 || repetitions > 3) throw new Error('repeats 必须为 1–3');
  const maxCalls = Number(arg('max-calls', '220'));
  if (!Number.isSafeInteger(maxCalls) || maxCalls < 1 || maxCalls > 300) throw new Error('max-calls 必须为 1–300');
  const maxRoundsPerSample = 5;
  const cap = Number(arg('max-tokens', '1800'));
  if (!Number.isSafeInteger(cap) || cap < 256 || cap > 8192) throw new Error('max-tokens 超出试验范围');
  settings.modelConfig.maxTokens = Math.min(settings.modelConfig.maxTokens || cap, cap);
  const baselineFiles = ['modules/agent/local-loop.mjs', 'modules/agent/model-client.mjs', 'modules/agent/runner.mjs',
    'prompts/reply/compose.mjs', 'prompts/reply/progressive.mjs', 'prompts/reply/understanding.mjs',
    'modules/agent/persona-pass.mjs', 'experiments/hana-methods/template.mjs', 'experiments/hana-methods/run.mjs'];
  const sourceHashes = Object.fromEntries(baselineFiles.map(name => [name, sha(fs.readFileSync(path.join(projectRoot, name)))]));
  const report = { version: 1, startedAt: new Date().toISOString(), phase, completed: false,
    actualWechatMessages: 0, actualExternalToolActions: 0, modelTransport: provider.apiFormat,
    model: selection, providerHost: new URL(provider.baseURL).host,
    controls: { personaMode: settings.persona.personaMode || 'standard', promptStrategy: settings.modelConfig.promptStrategy || 'legacy',
      temperature: settings.modelConfig.temperature ?? null, sharedMaxTokens: settings.modelConfig.maxTokens,
      savedMaxTokens: parseYAML(fs.readFileSync(path.join(dataRoot, 'config.yaml'), 'utf8')).modelConfig?.maxTokens ?? null,
      repetitions, maxCalls, maxRoundsPerSample, fixedClock: '2026-11-21T12:00:00+08:00',
      sameAuthoredPersonaAndIdentity: true, endpointAndKeySource: 'current App only; no alternate credentials or endpoint',
      crossVariantConcurrency: false, order: 'alternating AB/BA per case and repetition',
      mutations: 'only output files and isolated Electron profile',
      treatment: 'B appends the frozen method template to each system prompt; A uses the current prompt unchanged' },
    fingerprints: { cases: sha(fs.readFileSync(casesPath)), template: template.sha256, persona: sha(settings.persona),
      identity: sha(settings.identityMarkdown || ''), sourceHashes },
    template: { id: template.id, chars: template.chars, text: template.text },
    cases: chosen.map(item => ({ id: item.id, title: item.title, category: item.category, split: item.split })), rows: [] };
  const file = path.join(outDir, 'results.json');
  let callCount = 0;
  const persist = () => { report.summary = summarize(report); fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n'); };
  persist();
  console.log(JSON.stringify({ event: 'prepared', phase, cases: chosen.length, repetitions,
    model: selection, apiFormat: provider.apiFormat, personaMode: report.controls.personaMode,
    promptStrategy: report.controls.promptStrategy, templateChars: template.chars, outDir }));
  if (process.argv.includes('--preflight')) { report.preflight = true; persist(); return true; }
  const ctx = { llm: providers, agentDefaultModel: { currentSelection: () => selection } };
  const clock = Date.parse(report.controls.fixedClock);
  let halted = false;
  for (const [caseIndex, item] of chosen.entries()) {
    for (let repeat = 1; repeat <= repetitions; repeat++) {
      const order = (caseIndex + repeat) % 2 === 1 ? ['A', 'B'] : ['B', 'A'];
      for (const variant of order) {
        const started = Date.now();
        const row = { caseId: item.id, title: item.title, split: item.split, category: item.category,
          variant, repeat, startedAt: new Date(started).toISOString(), requests: [], tools: [], text: '' };
        report.rows.push(row); persist();
        const runner = new AppAgentRunner(ctx, () => selection, () => settings);
        const client = new ModelClient(providers);
        runner.client = { providers: { selectionRequest: async () => connection }, complete: async options => {
          if (row.requests.length >= maxRoundsPerSample) { const err = new Error('单样本模型轮次达到试验上限'); err.code = 'EVAL_ROUND_LIMIT'; throw err; }
          if (callCount >= maxCalls) { const err = new Error('本轮模型调用达到试验预算'); err.code = 'EVAL_CALL_LIMIT'; throw err; }
          callCount++;
          const actual = variant === 'B' ? withMethodTemplate(options, template.text) : options;
          const request = { index: row.requests.length + 1, startedAt: new Date().toISOString(),
            messageChars: actual.messages.reduce((sum, m) => sum + (typeof m.content === 'string' ? m.content.length : JSON.stringify(m.content).length), 0),
            systemChars: actual.messages.filter(m => m.role === 'system').reduce((sum, m) => sum + m.content.length, 0),
            tools: actual.tools.map(tool => tool.name), inputSha256: sha(actual.messages), baselineInputSha256: sha(options.messages) };
          row.requests.push(request); persist();
          const start = Date.now();
          try {
            const result = await client.complete({ ...actual, connection });
            Object.assign(request, stripPrivateResult(result));
            return result;
          } catch (error) { request.error = sanitizeError(error); throw error; }
          finally { request.elapsedMs = Date.now() - start; persist(); }
        } };
        console.log('START ' + item.id + ' ' + variant + ' repeat=' + repeat + ' calls=' + callCount);
        try {
          const result = await runner.run({ text: item.text, group: !!item.group, mode: item.mode || 'default', prompt: item.prompt || '',
            memory: item.memory, history: (item.history || []).map((entry, index) => ({ ...entry, time: entry.time ?? clock - (100 - index) * 1000 })),
            speaker: item.speaker || { id: 'eval-user', name: '测试用户' }, account: { id: 'eval-bot', nickname: settings.persona.name },
            tools: mockTools(item, row), now: () => item.sourceAt || clock, timeZone: 'Asia/Shanghai', signal: AbortSignal.timeout(180000) });
          row.text = result.text; row.personaPasses = result.personaPasses;
        } catch (error) { row.error = sanitizeError(error); }
        row.elapsedMs = Date.now() - started; row.finishedAt = new Date().toISOString(); persist();
        console.log('DONE ' + item.id + ' ' + variant + ' repeat=' + repeat + ' ms=' + row.elapsedMs +
          ' requests=' + row.requests.length + ' tools=' + row.tools.length + (row.error ? ' error=' + row.error.code : ''));
        if (row.error && ['MODEL_HTTP', 'MODEL_CONNECT_FAILED', 'MODEL_KEY_MISSING', 'CREDENTIAL_READ_FAILED', 'EVAL_CALL_LIMIT'].includes(row.error.code)) {
          report.halted = row.error; halted = true; break;
        }
      }
      if (halted) break;
    }
    if (halted) break;
  }
  report.completed = !halted && report.rows.every(row => row.finishedAt);
  report.finishedAt = new Date().toISOString();
  report.totalModelCalls = callCount;
  report.configFilesUnchanged = [...settings.files].every(([name, digest]) => sha(fs.readFileSync(name)) === digest);
  report.sourceFilesUnchanged = baselineFiles.every(name => sha(fs.readFileSync(path.join(projectRoot, name))) === sourceHashes[name]);
  persist();
  console.log(JSON.stringify({ event: 'finished', completed: report.completed, calls: callCount,
    configFilesUnchanged: report.configFilesUnchanged, sourceFilesUnchanged: report.sourceFilesUnchanged, summary: report.summary }));
  return report.completed && report.configFilesUnchanged && report.sourceFilesUnchanged;
}
