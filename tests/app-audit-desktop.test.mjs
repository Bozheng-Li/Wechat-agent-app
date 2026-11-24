import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createUpdater, createUpdateOperationTracker, DEFAULT_FEED } = require('../desktop/updates.cjs');
const { CredentialStore } = await import('../backend/platform/credentials.mjs');
const { ModelProviders, providerCredential } = await import('../backend/platform/providers.mjs');
const mainSource = fs.readFileSync(new URL('../desktop/main.cjs', import.meta.url), 'utf8');
const MAX_BLOCKMAP_BYTES = 8 * 1024 * 1024;

const sha512 = bytes => crypto.createHash('sha512').update(bytes).digest('base64');
function temporary(t) {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, 'wechat-audit-desktop-'));
  t.after(() => {
    const resolved = fs.realpathSync(root);
    assert.equal(path.dirname(resolved), parent);
    assert.match(path.basename(resolved), /^wechat-audit-desktop-/);
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return root;
}
function latestYml({ version = '9.9.9', name, bytes, size = bytes.length }) {
  const digest = sha512(bytes);
  return [
    `version: ${version}`,
    'files:',
    `  - url: ${name}`,
    `    sha512: ${digest}`,
    `    size: ${size}`,
    `path: ${name}`,
    `sha512: ${digest}`,
  ].join('\n');
}
function streamedResponse(chunks, onCancel = () => {}) {
  let index = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      if (index < chunks.length) controller.enqueue(chunks[index++]);
      else controller.close();
    },
    cancel: onCancel,
  }), { status: 200 });
}
function oversizedResponse(totalBytes, onCancel = () => {}) {
  let remaining = totalBytes;
  return new Response(new ReadableStream({
    pull(controller) {
      const size = Math.min(1024 * 1024, remaining);
      controller.enqueue(Buffer.alloc(size, 0x61));
      remaining -= size;
      if (!remaining) controller.close();
    },
    cancel: onCancel,
  }), { status: 200 });
}
function prefixThenEndlessResponse(prefix, onCancel = () => {}) {
  let sentPrefix = false;
  return new Response(new ReadableStream({
    pull(controller) {
      if (!sentPrefix) { controller.enqueue(prefix); sentPrefix = true; }
      else controller.enqueue(Buffer.alloc(1024, 0x61));
    },
    cancel: onCancel,
  }), { status: 200 });
}
function blockmap(bytes) {
  return zlib.gzipSync(Buffer.from(JSON.stringify({ version: 2, files: [{
    name: 'Setup.exe', checksums: [sha512(bytes).slice(0, 24)], sizes: [bytes.length],
  }] })));
}

test('desktop quit cancels updater work and waits for active download promises', async () => {
  const tracker = createUpdateOperationTracker();
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  let cancelled = 0, completed = false;
  const operation = tracker.run(async () => { started.resolve(); await finish.promise; return 'settled'; });
  await started.promise;
  const closing = tracker.close(() => { cancelled += 1; });
  void closing.then(() => { completed = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(cancelled, 1);
  assert.equal(completed, false, 'close must wait for a pending download');
  finish.resolve();
  assert.equal(await operation, 'settled');
  await closing;
  assert.equal(completed, true);
  await assert.rejects(tracker.run(async () => 'must not start'), { code: 'UPDATE_STOPPING' });
  assert.match(mainSource, /updateDownloads\.run\(\(\) => updater\.download/u);
  assert.match(mainSource, /await updateDownloads\.close\(\(\) => updater\.cancel\(\)\)/u);
});

test('download cancellation while waiting for feed prevents fallback and installer requests', async t => {
  for (const viaClose of [false, true]) {
    const directory = temporary(t), gate = Promise.withResolvers(), requested = Promise.withResolvers();
    const bytes = Buffer.from('synthetic feed-gate installer');
    const yml = latestYml({ name: 'Wechat-Agent-App-9.9.9-Setup.exe', bytes });
    const calls = [];
    const fetchImpl = (address, options) => {
      calls.push(address);
      requested.resolve(options.signal);
      return gate.promise;
    };
    const updater = createUpdater({ currentVersion: '0.1.0', feedURL: DEFAULT_FEED, fetchImpl, directory });
    const tracker = viaClose ? createUpdateOperationTracker() : null;
    const pending = tracker ? tracker.run(() => updater.download()) : updater.download();
    const feedSignal = await requested.promise;
    if (viaClose) {
      const closing = tracker.close(() => updater.cancel());
      assert.equal(feedSignal.aborted, true);
      gate.resolve(new Response(yml, { status: 404 }));
      await assert.rejects(pending, { code: 'UPDATE_CANCELLED' });
      await closing;
    } else {
      updater.cancel();
      assert.equal(feedSignal.aborted, true);
      gate.resolve(new Response(yml, { status: 404 }));
      await assert.rejects(pending, { code: 'UPDATE_CANCELLED' });
    }
    assert.deepEqual(calls, [DEFAULT_FEED], 'an aborted stable feed must not probe fallbacks or request installer bytes');
    assert.equal(updater.state().downloading, false);
    assert.equal(fs.existsSync(path.join(directory, 'updates')), false);
  }
});

test('oversized blockmap is bounded while streaming and falls back to a verified full download', async t => {
  const directory = temporary(t), updates = path.join(directory, 'updates');
  fs.mkdirSync(updates, { recursive: true });
  const previous = Buffer.from('synthetic old installer');
  const current = Buffer.from('synthetic new installer');
  const oldName = 'Wechat-Agent-App-0.1.6-Setup.exe';
  const newName = 'Wechat-Agent-App-0.1.7-Setup.exe';
  fs.writeFileSync(path.join(updates, oldName), previous);
  fs.writeFileSync(path.join(updates, oldName + '.blockmap'), blockmap(previous));
  fs.writeFileSync(path.join(updates, 'cache.json'), JSON.stringify({ entries: [{
    version: '0.1.6', fileName: oldName, size: previous.length, sha512: sha512(previous),
    fileURL: 'https://updates.example/releases/old/' + oldName, blockmapFile: '',
  }] }));
  const feedURL = 'https://updates.example/releases/new/latest.yml';
  const fileURL = new URL(newName, feedURL).href;
  const yml = latestYml({ version: '0.1.7', name: newName, bytes: current });
  let blockmapCancelled = false;
  const fetchImpl = async address => {
    if (address === feedURL) return new Response(yml, { status: 200 });
    if (address === fileURL + '.blockmap') return oversizedResponse(MAX_BLOCKMAP_BYTES * 4, () => { blockmapCancelled = true; });
    if (address === fileURL) return new Response(current, { status: 200, headers: { 'content-length': String(current.length) } });
    return new Response('', { status: 404 });
  };
  const updater = createUpdater({ currentVersion: '0.1.6', feedURL, fetchImpl, directory });
  const result = await updater.download();
  assert.equal(blockmapCancelled, true, 'oversized blockmap response must be cancelled');
  assert.equal(result.differential.used, false, 'invalid differential data must retain the full-download fallback');
  assert.equal(result.size, current.length);
  assert.deepEqual(fs.readFileSync(result.path), current);
  assert.equal(fs.existsSync(result.path + '.part'), false);
});

test('installer stream stops at feed size and removes its partial file', async t => {
  const directory = temporary(t), expected = Buffer.from('synthetic installer bytes');
  const name = 'Wechat-Agent-App-9.9.9-Setup.exe';
  const feedURL = 'https://updates.example/releases/latest.yml';
  const fileURL = new URL(name, feedURL).href;
  const yml = latestYml({ name, bytes: expected });
  let bodyCancelled = false;
  const fetchImpl = async address => {
    if (address === feedURL) return new Response(yml, { status: 200 });
    if (address === fileURL) return prefixThenEndlessResponse(expected, () => { bodyCancelled = true; });
    return new Response('', { status: 404 });
  };
  const updater = createUpdater({ currentVersion: '0.1.0', feedURL, fetchImpl, directory });
  await assert.rejects(updater.download(), { code: 'UPDATE_SIZE_MISMATCH' });
  assert.equal(bodyCancelled, true, 'the response stream must be cancelled when it exceeds the feed size');
  assert.deepEqual(fs.readdirSync(path.join(directory, 'updates')), []);
  assert.equal(updater.state().downloading, false);
});

function providerInput(baseURL, id = 'fixture-provider') {
  return { id, name: '本地合成服务', baseURL, models: [{ id: 'fixture-model' }], stream: false };
}
function providerFixture(t) {
  const root = temporary(t);
  const encryption = {
    isAvailable: () => true,
    encrypt: value => Buffer.from(value.split('').reverse().join('')),
    decrypt: value => value.toString().split('').reverse().join(''),
  };
  const credentials = new CredentialStore(root, encryption);
  const providers = new ModelProviders(root, credentials);
  return { root, credentials, providers };
}

test('provider registry write failure restores prior config and exact target ciphertext', async t => {
  const f = providerFixture(t);
  const old = providerInput('http://127.0.0.1:12001/v1');
  const next = providerInput('http://127.0.0.1:12002/v1');
  await f.providers.save(old, 'synthetic-old-key');
  const oldReference = providerCredential(old), nextReference = providerCredential(next);
  await f.credentials.set(nextReference, 'synthetic-target-key');
  const targetCiphertext = await f.credentials.snapshot(nextReference);
  const originalWrite = f.providers.write.bind(f.providers);
  let failed = false;
  f.providers.write = (...args) => {
    if (!failed) { failed = true; throw new Error('synthetic registry write failure'); }
    return originalWrite(...args);
  };
  await assert.rejects(f.providers.save(next, 'synthetic-new-key'), { code: 'PROVIDER_SAVE_FAILED' });
  const restarted = new ModelProviders(f.root, f.credentials);
  assert.equal(restarted.get(old.id).baseURL, old.baseURL);
  assert.equal((await restarted.selectionRequest({ provider: old.id, model: 'fixture-model' })).apiKey, 'synthetic-old-key');
  assert.deepEqual(await f.credentials.snapshot(nextReference), targetCiphertext, 'rollback must restore pre-existing encrypted bytes, not just remove the file');
  assert.equal(restarted.pendingCredentialDeletes.size, 0);
});

test('failed old-key cleanup persists a precise tombstone and blocks stale URL reuse across restart', async t => {
  const f = providerFixture(t);
  const old = providerInput('http://127.0.0.1:12101/v1');
  const next = providerInput('http://127.0.0.1:12102/v1');
  await f.providers.save(old, 'synthetic-old-key');
  const oldReference = providerCredential(old), originalDelete = f.credentials.delete.bind(f.credentials);
  f.credentials.delete = async reference => reference === oldReference ? false : originalDelete(reference);
  const saved = await f.providers.save(next, 'synthetic-new-key');
  assert.equal(saved.credentialCleanupPending, true);
  assert.equal(saved.credentialCleanupPendingCount, 1);
  assert.equal(saved.providers[0].credentialConfigured, true, 'the active endpoint still has its own new key');
  const persisted = JSON.parse(fs.readFileSync(f.providers.file, 'utf8'));
  assert.deepEqual(persisted.pendingCredentialDeletes, [oldReference]);
  assert(!fs.readFileSync(f.providers.file, 'utf8').includes('synthetic-'));
  await assert.rejects(f.providers.save(old, 'synthetic-should-not-replace-pending-key'), { code: 'PROVIDER_CREDENTIAL_CLEANUP_FAILED' });
  assert.equal(f.providers.get(old.id).baseURL, next.baseURL);
  assert.equal((await f.providers.selectionRequest({ provider: old.id, model: 'fixture-model' })).apiKey, 'synthetic-new-key');

  const restarted = new ModelProviders(f.root, f.credentials);
  assert.deepEqual([...restarted.pendingCredentialDeletes], [oldReference]);
  const stillPending = await restarted.list();
  assert.equal(stillPending.credentialCleanupPending, true);
  assert.equal(stillPending.providers[0].credentialConfigured, true);
  f.credentials.delete = originalDelete;
  const cleared = await restarted.list();
  assert.equal(cleared.credentialCleanupPending, false);
  assert.equal(await f.credentials.describe(oldReference).then(value => value.configured), false);
  assert.equal((await restarted.save(old, 'synthetic-fresh-old-key')).credentialCleanupPending, false);
  assert.equal((await restarted.selectionRequest({ provider: old.id, model: 'fixture-model' })).apiKey, 'synthetic-fresh-old-key');
});

test('provider removal reports a persisted cleanup tombstone and retries it after restart', async t => {
  const f = providerFixture(t), provider = providerInput('http://127.0.0.1:12201/v1');
  await f.providers.save(provider, 'synthetic-removal-key');
  const reference = providerCredential(provider), originalDelete = f.credentials.delete.bind(f.credentials);
  f.credentials.delete = async candidate => candidate === reference ? false : originalDelete(candidate);
  const removed = await f.providers.remove(provider.id);
  assert.deepEqual(removed.providers, []);
  assert.equal(removed.credentialCleanupPending, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.providers.file, 'utf8')).pendingCredentialDeletes, [reference]);
  await assert.rejects(f.providers.save(provider, 'synthetic-readded-key'), { code: 'PROVIDER_CREDENTIAL_CLEANUP_FAILED' });
  const restarted = new ModelProviders(f.root, f.credentials);
  assert.equal((await restarted.list()).credentialCleanupPending, true);
  f.credentials.delete = originalDelete;
  assert.equal((await restarted.retryCredentialCleanup()).credentialCleanupPending, false);
  assert.equal(await f.credentials.describe(reference).then(value => value.configured), false);
});

test('credential deletion distinguishes filesystem failure from idempotent ENOENT success', async t => {
  const f = providerFixture(t), reference = 'MODEL_' + 'a'.repeat(64);
  await f.credentials.set(reference, 'synthetic-delete-key');
  const file = f.credentials.file(reference), remove = fs.rmSync.bind(fs);
  const mock = t.mock.method(fs, 'rmSync', (target, options) => {
    if (target === file) throw Object.assign(new Error('synthetic access denied'), { code: 'EACCES' });
    return remove(target, options);
  });
  assert.equal(await f.credentials.delete(reference), false);
  assert.equal((await f.credentials.describe(reference)).configured, true);
  mock.mock.restore();
  assert.equal(await f.credentials.delete(reference), true);
  assert.equal(await f.credentials.delete(reference), true, 'force deletion keeps ENOENT idempotent');
});

test('small chunked installer remains downloadable and hash-verified under the new stream cap', async t => {
  const directory = temporary(t), bytes = Buffer.from('small synthetic installer');
  const name = 'Wechat-Agent-App-9.9.9-Setup.exe';
  const feedURL = 'https://updates.example/releases/latest.yml';
  const fileURL = new URL(name, feedURL).href;
  const yml = latestYml({ name, bytes });
  const fetchImpl = async address => {
    if (address === feedURL) return new Response(yml, { status: 200 });
    if (address === fileURL) return streamedResponse([bytes.subarray(0, 5), bytes.subarray(5)]);
    return new Response('', { status: 404 });
  };
  const updater = createUpdater({ currentVersion: '0.1.0', feedURL, fetchImpl, directory });
  const result = await updater.download();
  assert.equal(result.size, bytes.length);
  assert.deepEqual(fs.readFileSync(result.path), bytes);
  assert.equal(result.percent, 100);
  assert.equal(fs.existsSync(result.path + '.part'), false);
});
