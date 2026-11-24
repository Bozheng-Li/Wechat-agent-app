import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { atomicBytes } from '../storage/atomic-text.mjs';
import { ChannelError } from '../../shared/contracts.mjs';

const fail = message => { throw new ChannelError('PROVIDER_INVALID', message); };
export function modelBaseURL(value) {
  let url;
  try { url = new URL(value); } catch { fail('请输入模型服务的 API 根地址'); }
  if (typeof value !== 'string' || value.length > 2048 || url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
    fail('模型服务需要 HTTPS；本机模型可使用 localhost 的 HTTP 地址');
  return url.href.replace(/\/+$/, '').replace(/\/(?:chat\/completions|responses|completions)$/, '');
}
export const providerCredential = provider => 'MODEL_' + createHash('sha256').update(provider.id + '\n' + provider.baseURL).digest('hex');
export function validateProvider(input) {
  if (!input || typeof input !== 'object' || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(input.id)) fail('服务编号应为小写字母、数字或短横线');
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 100) fail('请输入服务名称，最多 100 字');
  if (!Array.isArray(input.models) || !input.models.length || input.models.length > 200) fail('请添加至少一个模型，最多 200 个');
  const names = new Set();
  const models = input.models.map(value => {
    const model = typeof value === 'string' ? { id: value } : value;
    if (!model || typeof model.id !== 'string' || !model.id.trim() || model.id.length > 200 || /[\s\u0000-\u001f]/u.test(model.id) || names.has(model.id)) fail('模型名称无效或重复');
    names.add(model.id);
    const efforts = model.reasoningEfforts ?? [];
    if (!Array.isArray(efforts) || efforts.length > 12 || efforts.some(e => !/^[a-z0-9_-]{1,30}$/.test(e))) fail('推理强度无效');
    return { id: model.id, name: String(model.name || model.id).slice(0, 200), vision: model.vision === true, reasoningEfforts: [...new Set(efforts)] };
  });
  return { id: input.id, name: input.name.trim(), baseURL: modelBaseURL(input.baseURL), models,
    stream: input.stream !== false, requiresKey: input.requiresKey !== false,
    // Chat Completions stays the default: it is what most relays expose. Responses is
    // the same provider spoken at /responses, where many relays do offer tool calls.
    apiFormat: input.apiFormat === 'responses' ? 'responses' : 'chat' };
}

export class ModelProviders {
  constructor(root, credentials) {
    this.file = path.join(root, 'providers.json'); this.credentials = credentials; this.queue = Promise.resolve();
    this.providers = [];
    this.pendingCredentialDeletes = new Set();
    if (fs.existsSync(this.file)) {
      try {
        const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.providers = data.providers.map(validateProvider);
        this.pendingCredentialDeletes = new Set((Array.isArray(data.pendingCredentialDeletes) ? data.pendingCredentialDeletes : [])
          .filter(reference => typeof reference === 'string' && /^MODEL_[a-f0-9]{64}$/.test(reference)));
      } catch { throw new ChannelError('PROVIDERS_UNREADABLE', '模型配置无法读取，原文件已保留；请检查 providers.json'); }
    }
  }
  get(id) {
    const provider = this.providers.find(value => value.id === id);
    if (!provider) throw new ChannelError('MODEL_UNAVAILABLE', '所选模型服务已不存在，请在模型设置中重新选择');
    return structuredClone(provider);
  }
  listProviders() { return this.providers.map(({ id, name }) => ({ id, name })); }
  async listModels(provider) { return this.get(provider).models.map(model => ({ ...model, inputModalities: model.vision ? ['text', 'image'] : ['text'] })); }
  async resolveModelInfo(provider, model) {
    const info = (await this.listModels(provider)).find(value => value.id === model);
    if (!info) throw new ChannelError('MODEL_UNAVAILABLE', '所选模型未配置，请检查模型设置');
    return { ...info, reasoning: { efforts: info.reasoningEfforts.map(id => ({ id, name: id })) } };
  }
  defaultSelection() { const first = this.providers[0]; return first ? { provider: first.id, model: first.models[0].id } : null; }
  async catalog() { return { groups: await Promise.all(this.providers.map(async ({ id, name }) => ({ id, name, models: await this.listModels(id) }))), default: this.defaultSelection(), failures: [] }; }
  write(providers, pendingCredentialDeletes = this.pendingCredentialDeletes) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const pending = [...pendingCredentialDeletes].filter(reference => /^MODEL_[a-f0-9]{64}$/.test(reference)).sort();
    const record = { version: 1, providers };
    if (pending.length) record.pendingCredentialDeletes = pending;
    atomicBytes(this.file, Buffer.from(JSON.stringify(record, null, 2) + '\n'));
    this.providers = providers;
    this.pendingCredentialDeletes = new Set(pending);
  }
  async retryPendingCredentialDeletes() {
    if (!this.pendingCredentialDeletes.size) return;
    const pending = new Set(this.pendingCredentialDeletes);
    for (const reference of pending) {
      let removed = false;
      try { removed = await this.credentials.delete(reference) !== false; } catch {}
      if (removed) pending.delete(reference);
    }
    if (pending.size !== this.pendingCredentialDeletes.size) {
      try { this.write(this.providers, pending); } catch { /* Keep the durable tombstone and retry later. */ }
    }
  }
  async listSnapshot() {
    const credentialCleanupPendingCount = this.pendingCredentialDeletes.size;
    const providers = await Promise.all(this.providers.map(async provider => {
      const pending = this.pendingCredentialDeletes.has(providerCredential(provider));
      return { ...provider, credentialConfigured: !pending && (await this.credentials.describe(providerCredential(provider))).configured };
    }));
    return {
      providers,
      credentialCleanupPending: credentialCleanupPendingCount > 0,
      credentialCleanupPendingCount,
      ...(credentialCleanupPendingCount ? { credentialCleanupWarning: '旧模型密钥密文待清理；列表/配置请求会按记录重试' } : {}),
    };
  }
  list() {
    const operation = this.queue.then(async () => {
      await this.retryPendingCredentialDeletes();
      return this.listSnapshot();
    });
    this.queue = operation.catch(() => {}); return operation;
  }
  save(input, apiKey) {
    const operation = this.queue.then(async () => {
      const provider = validateProvider(input);
      const previous = this.providers.find(value => value.id === provider.id);
      const reference = providerCredential(provider);
      if (this.pendingCredentialDeletes.has(reference)) {
        const removed = await this.credentials.delete(reference);
        if (removed === false) throw new ChannelError('PROVIDER_CREDENTIAL_CLEANUP_FAILED', '目标服务的旧 API Key 待清理；密钥已隔离，请稍后重试');
        const remaining = new Set(this.pendingCredentialDeletes); remaining.delete(reference);
        this.write(this.providers, remaining);
      }
      const writesCredential = apiKey !== undefined && apiKey !== '';
      const snapshot = writesCredential ? await this.credentials.snapshot(reference) : null;
      if (writesCredential) await this.credentials.set(reference, apiKey);
      const providers = [...this.providers];
      const index = providers.findIndex(value => value.id === provider.id);
      if (index < 0) providers.push(provider); else providers[index] = provider;
      const pending = new Set(this.pendingCredentialDeletes);
      if (previous && previous.baseURL !== provider.baseURL) pending.add(providerCredential(previous));
      try {
        this.write(providers, pending);
      } catch (error) {
        if (writesCredential) {
          try { await this.credentials.restore(reference, snapshot); }
          catch { throw new ChannelError('PROVIDER_SAVE_ROLLBACK_FAILED', '模型配置未保存，且原 API Key 状态恢复失败；请勿删除原配置，重启后检查密钥设置'); }
        }
        throw new ChannelError('PROVIDER_SAVE_FAILED', '模型配置未保存，原配置与 API Key 已保留；请重试');
      }
      await this.retryPendingCredentialDeletes();
      return this.listSnapshot();
    });
    this.queue = operation.catch(() => {}); return operation;
  }
  remove(id) {
    const operation = this.queue.then(async () => {
      const provider = this.providers.find(value => value.id === id);
      if (!provider) throw new ChannelError('MODEL_UNAVAILABLE', '该模型服务已不存在，列表已刷新');
      const pending = new Set(this.pendingCredentialDeletes);
      pending.add(providerCredential(provider));
      this.write(this.providers.filter(value => value.id !== provider.id), pending);
      await this.retryPendingCredentialDeletes();
      return this.listSnapshot();
    });
    this.queue = operation.catch(() => {}); return operation;
  }
  retryCredentialCleanup() {
    const operation = this.queue.then(async () => {
      await this.retryPendingCredentialDeletes();
      return this.listSnapshot();
    });
    this.queue = operation.catch(() => {}); return operation;
  }
  /** Ask an OpenAI-compatible endpoint for its model list; never stores the key. */
  async discover(input = {}, signal) {
    const baseURL = modelBaseURL(input.baseURL);
    let apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
    if (!apiKey && typeof input.id === 'string') {
      const saved = this.providers.find(value => value.id === input.id && value.baseURL === baseURL);
      if (saved) {
        const reference = providerCredential(saved);
        if (this.pendingCredentialDeletes.has(reference)) throw new ChannelError('PROVIDER_CREDENTIAL_CLEANUP_FAILED', '该 API Key 待清理，请先重试密钥清理');
        apiKey = (await this.credentials.resolve(reference))?.value || '';
      }
    }
    const headers = { accept: 'application/json' };
    if (apiKey) headers.authorization = 'Bearer ' + apiKey;
    let response;
    try {
      response = await fetch(baseURL + '/models', { headers, signal: AbortSignal.any([AbortSignal.timeout(25000), ...(signal ? [signal] : [])]) });
    } catch { throw new ChannelError('PROVIDER_DISCOVER_FAILED', '无法连接该地址，请检查网络、地址与服务状态'); }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403)
        throw new ChannelError('PROVIDER_DISCOVER_DENIED', '服务拒绝了这次请求（' + response.status + '），请检查 API 密钥');
      throw new ChannelError('PROVIDER_DISCOVER_FAILED', '服务返回 ' + response.status + '，暂时无法获取模型列表');
    }
    let body;
    try { body = await response.json(); } catch { throw new ChannelError('PROVIDER_DISCOVER_FAILED', '服务返回的内容无法解析为模型列表'); }
    const rows = Array.isArray(body?.data) ? body.data
      : Array.isArray(body?.models) ? body.models
        : Array.isArray(body) ? body : [];
    const seen = new Set(), models = [];
    for (const row of rows) {
      const id = typeof row === 'string' ? row : String(row?.id ?? row?.name ?? '');
      if (!id || id.length > 200 || /[\s\u0000-\u001f]/u.test(id) || seen.has(id)) continue;
      seen.add(id);
      models.push({ id, name: String((typeof row === 'object' && row?.name) || id).slice(0, 200) });
      if (models.length >= 500) break;
    }
    return { models };
  }
  async selectionRequest(selection) {
    const provider = this.get(selection.provider);
    const model = provider.models.find(value => value.id === selection.model);
    if (!model) throw new ChannelError('MODEL_UNAVAILABLE', '所选模型未配置');
    const reference = providerCredential(provider);
    if (this.pendingCredentialDeletes.has(reference)) throw new ChannelError('MODEL_KEY_MISSING', '该服务的 API Key 正在清理，请重新保存密钥后再试');
    const apiKey = (await this.credentials.resolve(reference))?.value;
    if (provider.requiresKey && !apiKey) throw new ChannelError('MODEL_KEY_MISSING', '请先在模型设置中保存此服务的 API Key');
    return { provider, model, apiKey };
  }
}
