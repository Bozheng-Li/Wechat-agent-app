import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { deflateSync } from 'node:zlib';
import { StateStore } from '../backend/storage/state-store.mjs';
import { identity } from '../backend/storage/keys.mjs';
import { MediaLibrary } from '../modules/media/library.mjs';
import { WechatStickerService } from '../modules/media/sticker-service.mjs';
import { crc32, inspectAssetImage } from '../modules/media/image-format.mjs';
import { ImageGenerationService, IMAGE_GENERATION_CREDENTIAL } from '../modules/media/image-generation.mjs';
import { imageGenerationMutation } from '../modules/media/image-generation-actions.mjs';
import { imageGenerationTool } from '../modules/tools/image-generation.mjs';
import { MomentsService } from '../modules/moments/service.mjs';
import { publicationTextHash } from '../shared/moments-publication.mjs';

const accountId = 'fixture-owner';
const now = () => 1700000000000;
const signal = () => new AbortController().signal;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const md5 = bytes => createHash('md5').update(bytes).digest('hex');
const unexpected = () => assert.fail('This fixture must never write to an external service');
const text = 'Synthetic post with intentionally repeated text.';

function temporary(t) {
  const base = fs.realpathSync(process.env.WECHAT_AUDIT_MEDIA_TEMP || os.tmpdir());
  const root = fs.mkdtempSync(path.join(base, 'wechat-audit-media-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), base);
    assert.match(path.basename(root), /^wechat-audit-media-/);
    fs.rmSync(root, { recursive: true });
  });
  return root;
}

function png({ pixels = [0, 180, 20, 20], compressed = deflateSync(Buffer.from(pixels)), split = false, interlace = 0 } = {}) {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]), length = Buffer.alloc(4), checksum = Buffer.alloc(4);
    length.writeUInt32BE(data.length); checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1); header.writeUInt32BE(1, 4);
  header[8] = 8; header[9] = 2; header[12] = interlace;
  const chunks = split ? [compressed.subarray(0, 3), compressed.subarray(3)] : [compressed];
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), ...chunks.map(bytes => chunk('IDAT', bytes)), chunk('IEND', Buffer.alloc(0))]);
}
const original = png();
const preview = png({ pixels: [0, 20, 180, 20] });

function media(t) {
  const store = new StateStore(temporary(t)), library = new MediaLibrary(store, { now });
  return { store, library };
}

function recover(t, query, transport, { publication, known = [], publishScope = 'blocked-list' } = {}) {
  const root = temporary(t), storeId = 'fixture-journal', requestId = 'fixture-request';
  const scopeKey = identity([accountId, 'owner', accountId, accountId]);
  const clientId = 'sns_' + digest([storeId, scopeKey, requestId, 'publish']);
  const directory = path.join(root, 'storage/moments/actions');
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, clientId + '.json');
  fs.writeFileSync(file, JSON.stringify({ version: 1, ownerStoreId: storeId, scopeKey, clientId, inputHash: digest(query), action: 'publish',
    createdAt: now(), finishedAt: now() + 5000, state: 'unknown', ...(publication ? { publication } : {}) }));
  const channel = {
    now,
    store: { root, data: { storeId }, settings: () => ({ publishScope, privatePeers: [], groups: [] }) },
    transport: { ...transport, writeMoments: unexpected },
    momentsAutomation: { data: { posts: known }, recordReceipt() {} },
  };
  channel.moments = new MomentsService(channel);
  return { run: () => channel.moments.reconcileOwnerPublication(query, accountId, requestId, signal(), () => {}),
    original: () => JSON.parse(fs.readFileSync(file, 'utf8')) };
}

const post = id => ({ id, author: { userId: accountId }, text, imageCount: 0, createdAt: now() / 1000 + 1 });

test('ambiguous legacy publication stays unknown after all matching timeline pages are checked', async t => {
  const cursors = [];
  const fixture = recover(t, { action: 'publish', text }, {
    readMoments: async ({ query }) => {
      cursors.push(query.cursor);
      return { accountId, action: 'timeline', source: 'wechat-sns-live', items: [post(query.cursor ? '101' : '102')], nextCursor: query.cursor ? null : 'next' };
    },
    readMomentsPublication: unexpected,
  }, { known: [post('102')] });
  assert.equal((await fixture.run()).kind, 'unknown');
  assert.deepEqual(cursors, [undefined, 'next']);
  assert.equal(fixture.original().state, 'unknown');
});

test('legacy publication with a nonadvancing cursor keeps its unknown receipt', async t => {
  let pages = 0;
  const fixture = recover(t, { action: 'publish', text }, {
    readMoments: async () => ({ accountId, action: 'timeline', source: 'wechat-sns-live', items: [post('102')], nextCursor: (pages++, 'same') }),
    readMomentsPublication: unexpected,
  });
  assert.equal((await fixture.run()).kind, 'unknown');
  assert.equal(pages, 2);
});

for (const [publishScope, blockedUserIds, expected] of [
  ['blocked-list', ['fixture-blocked'], 'published'],
  ['blocked-list', [], 'published-unverified'],
  ['authorized', ['fixture-blocked'], 'published-unverified'],
]) test(`recovery checks the evidence for ${publishScope} with ${blockedUserIds.length} confirmed exclusions`, async t => {
  const query = { action: 'publish', text, blockedUserIds: ['fixture-blocked'], blockedLabelIds: [] };
  const publication = { accountId, postId: '101', createdAt: post('101').createdAt, textHash: publicationTextHash(text), imageCount: 0,
    submittedBlockedUserIds: query.blockedUserIds, returnedBlockedUserIds: null, audienceSource: 'wechat-contacts-live', audienceFetchedAt: new Date(now()).toISOString(),
    audienceSelection: { blockedUserIds: query.blockedUserIds, blockedLabelIds: [] } };
  const fixture = recover(t, query, {
    readMoments: unexpected,
    readMomentsPublication: async () => ({ accountId, postId: '101', text, imageCount: 0, createdAt: publication.createdAt,
      contentAvailable: true, audienceComplete: true, blockedUserIds }),
  }, { publication, publishScope });
  const result = await fixture.run();
  assert.equal(result.kind, expected);
  if (result.kind === 'published') {
    assert.equal(result.receipt.delivery, 'verified-existing');
    assert.equal(result.receipt.audienceConfirmed, true);
    assert.equal(result.receipt.authorizationConfirmed, undefined);
    assert.deepEqual(result.receipt.blockedUserIds, blockedUserIds);
    assert.equal(fixture.original().state, 'succeeded');
  } else assert.equal(fixture.original().state, 'unknown');
});

test('deleting and reimporting identical bytes prevents an old description from changing the new item', async t => {
  const { library } = media(t), input = { kind: 'image', data: original.toString('base64') };
  const originalId = library.import(accountId, { ...input, name: 'before.png' }).assetIds[0];
  const started = Promise.withResolvers(), release = Promise.withResolvers();
  const job = library.describe(accountId, [originalId], { describeImages: () => { started.resolve(); return release.promise; } }, signal());
  await started.promise;
  library.remove(accountId, [originalId]);
  const reimported = library.import(accountId, { ...input, name: 'after.png' });
  assert.equal(reimported.assetIds[0], originalId);
  release.resolve(['Old result']);
  assert.equal((await job).skipped, 1);
  assert.equal(library.resolveAsset(accountId, originalId).description, '');
});

test('a sticker upgrade records original quality and keeps only content still referenced by the library', t => {
  const { library } = media(t);
  const sticker = md5(original);
  const save = (content, quality) => library.saveWechatSticker(accountId, { md5: sticker, source: 'favorite', favorite: true, content, quality }).asset;
  const oldFile = library.file(accountId, save(preview, 'preview'));
  assert.equal(fs.existsSync(oldFile), true);
  save(original, 'preview');
  assert.equal(fs.existsSync(oldFile), false);
  const upgraded = save(original, 'original');
  assert.equal(upgraded.previewQuality, 'original');
  assert.equal(save(preview, 'preview').contentSha256, upgraded.contentSha256);
  assert.equal(fs.existsSync(library.file(accountId, upgraded)), true);
});

for (const change of ['reconnect as the same account', 'rotate authorization generation']) test(`favorite preview bytes are discarded after ${change}`, async t => {
  const { store, library } = media(t), started = Promise.withResolvers(), release = Promise.withResolvers(), sticker = md5(original);
  let current = accountId, authorization = new AbortController();
  const transport = new EventEmitter();
  transport.status = () => ({ online: true, account: { id: current } });
  transport.readStickers = async () => ({ complete: true, items: [{ md5: sticker, previewAvailable: true }] });
  transport.readStickerContent = async (_params, childSignal) => { started.resolve(childSignal); return release.promise; };
  const service = new WechatStickerService({ store, library, now, transport, authorization: { combine: () => authorization.signal } });
  service.nextSync.set(accountId, Infinity); service.nextSync.set('fixture-other', Infinity);
  t.after(async () => { release.resolve({}); await service.close(); });
  await service.sync(accountId);
  const oldSignal = await started.promise;
  if (change.startsWith('reconnect')) {
    current = 'fixture-other'; transport.emit('status');
    current = accountId; transport.emit('status');
  } else { authorization.abort(); authorization = new AbortController(); }
  assert.equal(oldSignal.aborted, true);
  release.resolve({ stickerMd5: sticker, data: original.toString('base64'), quality: 'original' });
  await service.whenIdle();
  assert.equal(library.list(accountId).items[0].bytes, 0);
});

function imageConfig({ bindingFails = false, priorDefaultRemoved = false } = {}) {
  const values = new Map([[IMAGE_GENERATION_CREDENTIAL, 'fixture-legacy-value']]), calls = [];
  const configuration = host => ({ enabled: true, endpoint: `https://${host}.invalid/v1`, model: 'fixture-model' });
  let current = priorDefaultRemoved ? {} : configuration('original');
  const store = { data: {}, config: {
    assertCurrent() {}, section: () => current, snapshot: () => ({ imageGeneration: current }), commit: next => { current = next.imageGeneration; },
  } };
  const credentials = { resolve: async ref => values.has(ref) ? { value: values.get(ref) } : undefined,
    describe: async ref => ({ configured: values.has(ref) }), set: async (ref, value) => {
      if (bindingFails) throw Error('Synthetic credential storage failure');
      values.set(ref, value);
    },
  };
  const open = () => new ImageGenerationService({ credentials }, store, { fetchImpl: async (endpoint, options) => {
    calls.push({ endpoint, authorization: options.headers.authorization });
    return Response.json({ data: [{ b64_json: original.toString('base64') }] });
  } });
  const set = (service, host) => imageGenerationMutation({ store, channel: { imageGeneration: service }, lifetime: signal(),
    assertLive: currentSignal => currentSignal.throwIfAborted(), status: () => service.status() }, 'imageGeneration.configure', { settings: configuration(host) });
  return { values, calls, open, set, restoreWrites: () => { bindingFails = false; } };
}

test('legacy image keys continue serving the loaded address but cannot move to another endpoint across restart', async () => {
  const fixture = imageConfig(), service = fixture.open(), options = { prompt: 'Synthetic drawing' };
  await service.refreshCredential();
  assert.equal(service.status().credentialConfigured, true);
  await service.generate(options, signal());
  assert.equal(fixture.calls[0].authorization, 'Bearer fixture-legacy-value');
  await fixture.set(service, 'other');
  const restarted = fixture.open(); await restarted.refreshCredential();
  assert.equal(restarted.status().credentialConfigured, false);
  await assert.rejects(restarted.generate(options, signal()), { code: 'IMAGE_GENERATION_CREDENTIAL' });
  assert.equal(fixture.calls.length, 1);
  await restarted.configureCredential('fixture-other-value', signal());
  await restarted.generate(options, signal());
  assert.equal(fixture.calls[1].authorization, 'Bearer fixture-other-value');
  await fixture.set(restarted, 'original');
  await restarted.generate(options, signal());
  assert.equal(fixture.calls[2].authorization, 'Bearer fixture-legacy-value');
  assert.equal(fixture.values.get(IMAGE_GENERATION_CREDENTIAL), 'fixture-legacy-value');
});

test('an orphaned legacy key cannot bind to a provider created after startup or after restart', async () => {
  const fixture = imageConfig({ priorDefaultRemoved: true }), service = fixture.open();
  await fixture.set(service, 'other');
  const restarted = fixture.open();
  await assert.rejects(restarted.generate({ prompt: 'Synthetic drawing' }, signal()), { code: 'IMAGE_GENERATION_CREDENTIAL' });
  assert.equal(fixture.calls.length, 0);
  assert.equal(fixture.values.get(IMAGE_GENERATION_CREDENTIAL), 'fixture-legacy-value');
});

test('a failed legacy credential binding leaves the original endpoint and saved key recoverable', async () => {
  const fixture = imageConfig({ bindingFails: true }), service = fixture.open();
  await assert.rejects(fixture.set(service, 'other'), { code: 'IMAGE_GENERATION_CREDENTIAL' });
  await assert.rejects(service.generate({ prompt: 'Synthetic drawing' }, signal()), { code: 'IMAGE_GENERATION_CREDENTIAL' });
  assert.match(service.settings().providers[0].endpoint, /^https:\/\/original\.invalid/);
  assert.equal(fixture.values.get(IMAGE_GENERATION_CREDENTIAL), 'fixture-legacy-value');
  assert.equal(fixture.calls.length, 0);
  fixture.restoreWrites();
  await service.refreshCredential();
  assert.equal(service.status().credentialConfigured, true);
});

test('overlapping image requests share one generation and cannot replace the same reply attachment', async () => {
  const started = Promise.withResolvers(), release = Promise.withResolvers(), selected = [];
  let calls = 0;
  const tool = imageGenerationTool({ scope: { accountId }, imageGeneration: { generate: async () => {
    calls++; started.resolve(); await release.promise;
    return { bytes: original, mediaType: 'image/png' };
  } }, library: { import: () => ({ assetIds: ['local-image'] }), resolveAsset: () => ({ kind: 'image' }) }, select: asset => selected.push(asset) });
  const args = { prompt: 'Synthetic drawing' };
  const first = tool.execute(args, { signal: signal() });
  await started.promise;
  const duplicate = tool.execute(args, { signal: signal() });
  assert.equal(JSON.parse(await tool.execute({ prompt: 'Another drawing' }, { signal: signal() })).code, 'IMAGE_GENERATION_ALREADY_ATTEMPTED');
  release.resolve();
  assert.equal(await first, await duplicate);
  assert.equal(calls, 1);
  assert.equal(selected.length, 1);
});

test('PNG import rejects damaged scan data even when the chunk lengths and CRCs are correct', t => {
  const { library } = media(t);
  for (const bytes of [png({ compressed: Buffer.from([255, 255]) }), png({ pixels: [0] }), png({ pixels: [5, 180, 20, 20] })]) {
    assert.throws(() => library.import(accountId, { name: 'damaged.png', kind: 'image', data: bytes.toString('base64') }), { code: 'ASSET_IMAGE_INVALID' });
  }
  assert.equal(library.list(accountId).total, 0);
  assert.equal(inspectAssetImage(png({ split: true, interlace: 1 })).width, 1);
});

test('closing media uploads still cleans the second part when the first one cannot be unlinked', t => {
  const { library } = media(t);
  const begin = () => library.beginUpload(accountId, { name: 'fixture.png', kind: 'image', size: 1 });
  const first = library.upload(accountId, begin().uploadId).file;
  const second = library.upload(accountId, begin().uploadId).file;
  fs.unlinkSync(first); fs.mkdirSync(first);
  assert.throws(() => library.close(), { code: 'ASSET_UPLOAD_INVALID' });
  assert.equal(library.uploads.size, 0);
  assert.equal(fs.existsSync(second), false);
});
