import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import { StateStore } from '../backend/storage/state-store.mjs';
import { ImageGenerationService, IMAGE_GENERATION_CREDENTIAL, imageGenerationCredential } from '../modules/media/image-generation.mjs';
import { MomentsMaterials } from '../modules/moments/materials.mjs';
import { ChannelError } from '../shared/contracts.mjs';
import { imageGenerationSettings } from '../shared/image-generation.mjs';
import { stickerPng } from './fixtures/stickers.mjs';

const png = stickerPng();
const signal = () => new AbortController().signal;
const response = () => Response.json({ data: [{ b64_json: png.toString('base64') }] });
const provider = (id, extra = {}) => ({ id, name: '接口 ' + id, endpoint: `https://${id}-image.invalid/v1`, models: ['shared-image', id + '-image'], defaultModel: 'shared-image', ...extra });
const settings = () => ({ enabled: true, defaultProviderId: 'first', providers: [provider('first'), provider('second', { defaultModel: 'second-image', size: '1536x1024', quality: 'high', responseFormat: 'b64_json', timeoutSeconds: 600 })] });
function fixture(t, fetchImpl = async () => response()) {
  const base = fs.realpathSync(process.env.WECHAT_AUDIT_MEDIA_TEMP || os.tmpdir());
  const root = fs.mkdtempSync(path.join(base, 'wechat-image-providers-')), store = new StateStore(root);
  const save = value => { const next = store.config.snapshot(store.data); next.imageGeneration = imageGenerationSettings(value); store.config.commit(next); };
  save(settings());
  const credentials = new Map(store.config.section('imageGeneration').providers.map(item => [imageGenerationCredential(item), item.id + '-private-key']));
  const resolved = [], written = [];
  const ctx = { credentials: {
    resolve: async ref => { resolved.push(ref); return credentials.has(ref) ? { value: credentials.get(ref) } : undefined; },
    describe: async ref => ({ configured: credentials.has(ref) }),
    set: async (ref, key) => { written.push(ref); credentials.set(ref, key); },
  } };
  const service = new ImageGenerationService(ctx, store, { fetchImpl });
  t.after(() => { assert.equal(path.dirname(fs.realpathSync(root)), base); assert.match(path.basename(root), /^wechat-image-providers-/); fs.rmSync(root, { recursive: true, force: true }); });
  return { root, store, service, save, credentials, resolved, written, ctx };
}
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test('old single-interface YAML retains its default model, options and dedicated credential through reload', async t => {
  const f = fixture(t);
  const legacy = { enabled: true, endpoint: 'https://old-image.invalid/v1/', model: 'old-image', size: '2048x2048', quality: 'medium', responseFormat: 'url', timeoutSeconds: 600 };
  const yaml = { ...parse(fs.readFileSync(f.store.config.file, 'utf8')), imageGeneration: legacy };
  fs.writeFileSync(f.store.config.file, stringify(yaml));
  f.credentials.set(IMAGE_GENERATION_CREDENTIAL, 'legacy-private-key');
  const loaded = new StateStore(f.root), service = new ImageGenerationService(f.ctx, loaded, { fetchImpl: async () => response() });
  const migrated = service.settings();
  assert.equal(migrated.defaultProviderId, 'default'); assert.equal(migrated.providers.length, 1);
  assert.deepEqual(migrated.providers[0].models, ['old-image']); assert.equal(migrated.providers[0].timeoutSeconds, 600);
  assert.equal(migrated.providers[0].quality, 'medium'); assert.equal(migrated.providers[0].responseFormat, 'url');
  assert.notEqual(imageGenerationCredential(migrated.providers[0]), IMAGE_GENERATION_CREDENTIAL);
  await service.refreshCredential(); assert.equal(service.status().credentialConfigured, true);
  assert.equal((await service.generate({ prompt: '旧配置生成图片' }, signal())).model, 'old-image');
  assert.equal(f.resolved.at(-1), IMAGE_GENERATION_CREDENTIAL);
  const reopened = new StateStore(f.root), restarted = new ImageGenerationService(f.ctx, reopened, { fetchImpl: async () => response() });
  assert.deepEqual(restarted.settings(), migrated);
  assert.equal((await restarted.generate({ prompt: '重启后沿用原接口' }, signal())).model, 'old-image');
  assert.equal(f.written.length, 1, 'the original address binding is persisted only once');
});

for (const [name, change] of [
  ['duplicate interfaces', value => value.providers.push({ ...value.providers[0] })],
  ['duplicate models', value => value.providers[0].models.push(' shared-image ')],
  ['unknown default interface', value => { value.defaultProviderId = 'unknown'; }],
  ['null enabled state', value => { value.enabled = null; }],
  ['null default interface', value => { value.defaultProviderId = null; }],
  ['unknown default model', value => { value.providers[0].defaultModel = 'unknown'; }],
  ['embedded API key', value => { value.providers[0].apiKey = 'private-key'; }],
  ['arbitrary credential reference', value => { value.providers[0].credentialRef = 'CHAT_API_KEY'; }],
  ['mixed old and new settings', value => { value.model = 'ambiguous'; }],
  ['non-string endpoint', value => { value.providers[0].endpoint = {}; }],
]) test(`multiple image settings reject ${name}`, () => {
  const value = settings(); change(value); assert.throws(() => imageGenerationSettings(value), { code: 'IMAGE_GENERATION_CONFIG' });
});

test('one interface supports multiple explicit models using the same credential and its defaults', async t => {
  const calls = [], f = fixture(t, async (url, options) => { calls.push({ url, options }); return response(); });
  const result = await f.service.generate({ prompt: '绘制默认图片' }, signal());
  const alternate = await f.service.generate({ prompt: '绘制其他模型图片', model: 'first-image', size: '2048x2048' }, signal());
  assert.equal(result.providerId, 'first'); assert.equal(result.model, 'shared-image'); assert.equal(alternate.model, 'first-image');
  assert(calls.every(call => call.url === 'https://first-image.invalid/v1/images/generations' && call.options.headers.authorization === 'Bearer first-private-key'));
  assert.deepEqual(calls.map(call => JSON.parse(call.options.body).model), ['shared-image', 'first-image']);
  assert.equal(JSON.parse(calls[1].options.body).size, '2048x2048'); assert.equal(new Set(f.resolved).size, 1);
});

test('image interfaces accept and preserve an explicit one-hour timeout without exceeding it', async t => {
  const f = fixture(t), value = f.service.settings(), deadlines = [];
  value.providers[0].timeoutSeconds = 3600; f.save(value);
  assert.equal(new ImageGenerationService(f.ctx, new StateStore(f.root)).settings().providers[0].timeoutSeconds, 3600);
  t.mock.method(AbortSignal, 'timeout', milliseconds => { deadlines.push(milliseconds); return new AbortController().signal; });
  await f.service.generate({ prompt: '一小时预算的图片' }, signal()); assert.deepEqual(deadlines, [3600000]);
  value.providers[0].timeoutSeconds = 3601; assert.throws(() => imageGenerationSettings(value), { code: 'IMAGE_GENERATION_CONFIG' });
});

test('cross-interface selection uses the chosen model, options and key, including identically named models', async t => {
  const calls = [], f = fixture(t, async (url, options) => { calls.push({ url, options }); return response(); });
  await f.service.generate({ prompt: '第二接口', providerId: 'second' }, signal());
  await f.service.generate({ prompt: '同名模型', providerId: 'second', model: 'shared-image' }, signal());
  assert(calls.every(call => call.url === 'https://second-image.invalid/v1/images/generations' && call.options.headers.authorization === 'Bearer second-private-key'));
  assert.deepEqual(JSON.parse(calls[0].options.body), { model: 'second-image', prompt: '第二接口', n: 1, size: '1536x1024', quality: 'high', response_format: 'b64_json' });
  assert.equal(JSON.parse(calls[1].options.body).model, 'shared-image');
  const current = f.service.settings(); current.defaultProviderId = 'second'; f.save(current);
  assert.equal((await f.service.generate({ prompt: '更换默认接口' }, signal())).providerId, 'second');
});

for (const [args, code] of [[{ providerId: 'missing' }, 'IMAGE_GENERATION_PROVIDER'], [{ model: 'second-image' }, 'IMAGE_GENERATION_MODEL'], [{ providerId: 'second', model: 'missing' }, 'IMAGE_GENERATION_MODEL']])
  test(`invalid image selection is rejected before credentials or HTTP: ${JSON.stringify(args)}`, async t => {
    let calls = 0; const f = fixture(t, async () => { calls++; return response(); });
    await assert.rejects(() => f.service.generate({ prompt: '生成图片', ...args }, signal()), { code });
    assert.equal(calls, 0); assert.equal(f.resolved.length, 0);
  });

test('a selected interface without a key never borrows another interface credential', async t => {
  let calls = 0; const f = fixture(t, async () => { calls++; return response(); });
  const ref = imageGenerationCredential(f.service.settings().providers[1]); f.credentials.delete(ref);
  await assert.rejects(() => f.service.generate({ prompt: '生成图片', providerId: 'second' }, signal()), { code: 'IMAGE_GENERATION_CREDENTIAL' });
  assert.deepEqual(f.resolved, [ref]); assert.equal(calls, 0);
});

test('credentials remain separate for different interfaces at the same address and for a changed address', async t => {
  const f = fixture(t), value = f.service.settings();
  value.providers[1].endpoint = value.providers[0].endpoint; f.save(value);
  const [first, second] = f.service.settings().providers;
  assert.notEqual(imageGenerationCredential(first), imageGenerationCredential(second));
  await f.service.configureCredential('second-new-key', signal(), { providerId: second.id, endpoint: second.endpoint });
  assert.equal(f.credentials.get(imageGenerationCredential(first)), 'first-private-key');
  value.providers[1].endpoint = 'https://changed-image.invalid/v1'; f.save(value);
  await f.service.refreshCredential();
  assert.equal(f.service.status().providers[0].credentialConfigured, true); assert.equal(f.service.status().providers[1].credentialConfigured, false);
  await assert.rejects(() => f.service.generate({ prompt: '生成图片', providerId: 'second' }, signal()), { code: 'IMAGE_GENERATION_CREDENTIAL' });
  await assert.rejects(() => f.service.configureCredential('incorrect-address-key', signal(), { providerId: 'second', endpoint: second.endpoint }), { code: 'IMAGE_GENERATION_CHANGED' });
  assert.equal(f.written.length, 1);
});

test('configuration changes while resolving a key stop the old request before HTTP', async t => {
  let calls = 0; const f = fixture(t, async () => { calls++; return response(); });
  const started = deferred(), key = deferred(); f.ctx.credentials.resolve = async () => { started.resolve(); return key.promise; };
  const pending = f.service.generate({ prompt: '生成图片' }, signal()); await started.promise;
  const value = f.service.settings(); value.defaultProviderId = 'second'; f.save(value); key.resolve({ value: 'first-private-key' });
  await assert.rejects(() => pending, { code: 'IMAGE_GENERATION_CHANGED' }); assert.equal(calls, 0);
});

test('changing a selected key while generating prevents the old image from being accepted', async t => {
  const started = deferred(), image = deferred();
  const f = fixture(t, async () => { started.resolve(); return image.promise; });
  const pending = f.service.generate({ prompt: '生成图片', providerId: 'second' }, signal()); await started.promise;
  await f.service.configureCredential('replacement-key', signal(), { providerId: 'second' }); image.resolve(response());
  await assert.rejects(() => pending, { code: 'IMAGE_GENERATION_CHANGED' });
  assert.equal(f.credentials.get(imageGenerationCredential(f.service.settings().providers[0])), 'first-private-key');
});

test('removing an interface during credential saving cannot apply its key to the remaining interface', async t => {
  const f = fixture(t), started = deferred(), write = deferred(), old = f.service.settings().providers[1];
  f.ctx.credentials.set = async (ref, key) => { started.resolve(); await write.promise; f.credentials.set(ref, key); };
  const pending = f.service.configureCredential('removed-interface-key', signal(), { providerId: 'second' }); await started.promise;
  const value = f.service.settings(); value.providers.pop(); f.save(value); write.resolve();
  await assert.rejects(() => pending, { code: 'IMAGE_GENERATION_CHANGED' });
  assert.equal(f.credentials.get(imageGenerationCredential(old)), 'removed-interface-key');
  assert.equal(f.credentials.get(imageGenerationCredential(f.service.settings().providers[0])), 'first-private-key');
});

test('the materials tool advertises the actual model catalog and saves exact API bytes without secrets', async t => {
  const f = fixture(t), accountId = 'fixture-owner', imported = [];
  const channel = { store: f.store, now: Date.now, transport: { status: () => ({ online: true, account: { id: accountId } }) },
    runner: { describeImage: async () => '合成画面' }, imageGeneration: f.service };
  const materials = new MomentsMaterials(channel); materials.configure(accountId, { generatedImagesEnabled: true });
  const getTool = controller => materials.webTools(accountId, controller.signal, () => {}, imported).find(item => item.name === 'wechat_moments_material_generate');
  const control = new AbortController(), tool = getTool(control), catalog = JSON.parse(tool.description.split('可用接口与模型：')[1]);
  assert.equal(catalog.defaultProviderId, 'first');
  assert.deepEqual(catalog.providers.map(provider => provider.providerId), ['first', 'second']);
  assert.deepEqual([...new Set(catalog.providers.flatMap(provider => provider.models))], ['shared-image', 'first-image', 'second-image']);
  assert(!tool.description.includes('private-key'));
  const result = JSON.parse(await tool.execute({ title: '合成作品', prompt: '使用第二接口绘制', providerId: 'second', model: 'shared-image' }, { signal: control.signal }));
  assert.equal(result.ok, true); assert.equal(result.item.generatedSource.providerId, 'second'); assert.equal(result.item.generatedSource.model, 'shared-image');
  assert.deepEqual(materials.image(accountId, result.item.id).bytes, png);
  assert.equal(imported.length, 1); assert(!JSON.stringify(imported).includes('private-key')); assert(!JSON.stringify(imported).includes('b64_json'));
  const late = new AbortController(), lateTool = getTool(late);
  f.service.fetchImpl = async () => { late.abort(new ChannelError('CANCELLED', '取消')); return response(); };
  await assert.rejects(() => lateTool.execute({ title: '迟到的作品', prompt: '迟到结果', providerId: 'second' }, { signal: late.signal }), { code: 'CANCELLED' });
  assert.equal(materials.list(accountId).items.length, 1);
  assert.equal(imported.length, 1);
});

test('HTTP failures do not automatically retry or switch to another interface or model', async t => {
  const calls = [], f = fixture(t, async (url, options) => { calls.push({ url, options }); return new Response('second-private-key', { status: 401 }); });
  await assert.rejects(() => f.service.generate({ prompt: '生成图片', providerId: 'second', model: 'shared-image' }, signal()), error => error.code === 'IMAGE_GENERATION_HTTP' && !error.message.includes('private-key'));
  assert.equal(calls.length, 1); assert.match(calls[0].url, /second-image/); assert.equal(JSON.parse(calls[0].options.body).model, 'shared-image');
});

test('HTTP request payloads route distinct models and per-interface keys without exposing credentials in status or YAML', async t => {
  const requests = [];
  const f = fixture(t, async (url, options) => {
    assert.equal(options.method, 'POST'); assert.equal(options.redirect, 'error');
    assert.equal(options.headers['content-type'], 'application/json');
    requests.push({ path: new URL(url).pathname, key: options.headers.authorization, body: JSON.parse(options.body) });
    return response();
  });
  const value = f.service.settings();
  value.providers.forEach(item => { item.endpoint = `http://fixture.invalid/${item.id}/v1`; }); f.save(value);
  for (const item of f.service.settings().providers) await f.service.configureCredential(item.id + '-http-key', signal(), { providerId: item.id });
  const restarted = new ImageGenerationService(f.ctx, new StateStore(f.root), { fetchImpl: f.service.fetchImpl });
  await restarted.refreshCredential();
  for (const [providerId, model] of [['first', 'shared-image'], ['first', 'first-image'], ['second', 'shared-image']])
    assert.deepEqual((await restarted.generate({ prompt: '合成 HTTP 图片', providerId, model }, signal())).bytes, png);
  assert.deepEqual(requests.map(item => [item.path, item.key, item.body.model]), [
    ['/first/v1/images/generations', 'Bearer first-http-key', 'shared-image'], ['/first/v1/images/generations', 'Bearer first-http-key', 'first-image'],
    ['/second/v1/images/generations', 'Bearer second-http-key', 'shared-image'],
  ]);
  assert(restarted.status().providers.every(item => item.credentialConfigured));
  assert(!JSON.stringify(restarted.status()).includes('http-key')); assert(!fs.readFileSync(f.store.config.file, 'utf8').includes('http-key'));
});
