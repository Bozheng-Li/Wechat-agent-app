import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import { parse } from 'yaml';
import { StateStore } from '../backend/storage/state-store.mjs';
import { acquireLock } from '../backend/storage/locks.mjs';
import { readWorkspaceLocation, migrateWorkspaceRoot } from '../backend/storage/workspace.mjs';
import { applySwitch, planSwitch, readLocation, resolveDataRoot, writeLocation } from '../backend/storage/data-root.mjs';
import { purgeConversationData } from '../modules/authorization/conversations.mjs';

const base = path.resolve(import.meta.dirname, '../artifacts/deep-audit/storage');
const accountId = 'audit-owner', peerId = 'audit-friend';
const scope = { accountId, chatType: 'private', peerId };
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const yaml = file => parse(fs.readFileSync(file, 'utf8'));
function fixture(t) {
  fs.mkdirSync(base, { recursive: true });
  const root = fs.mkdtempSync(path.join(base, 'source-test-'));
  t.after(() => {
    const canonical = fs.realpathSync(root);
    assert.equal(path.dirname(canonical), fs.realpathSync(base));
    assert(path.basename(canonical).startsWith('source-test-'));
    fs.rmSync(canonical, { recursive: true, force: true });
  });
  return name => { const result = path.join(root, name); fs.mkdirSync(result, { recursive: true }); return result; };
}
function archive(root) {
  const store = new StateStore(root);
  store.configure(accountId, { ...store.settings(accountId), privatePeers: [peerId], enabled: false });
  store.setConversationSettings(accountId, 'private', peerId, store.conversationSettings(accountId, 'private', peerId));
  store.remember('audit-original', 10000, { ...scope, key: 'audit-original', state: 'sent', question: 'synthetic private content' });
  return store;
}
function plan(home, source, target, storeId) {
  if (home !== source) writeLocation(home, { root: source, storeId });
  applySwitch(home, planSwitch(home, { target, mode: 'copy' }));
}
const archiveFile = store => path.join(Object.values(store.data.conversations)[0].directory, 'conversation.json');
function purgeChannel(store) {
  return { store, now: () => 30000, memory: { index: { conversations: {} }, saveIndex() {} },
    imageMemory: { root: path.join(store.root, 'storage/memory/images'), errors: new Map(), directory: input =>
      path.join(store.root, input.collection === 'generated' ? 'storage/memory/generated-images' : 'storage/memory/images', input.key) } };
}
function revoked(store) {
  store.configure(accountId, { ...store.settings(accountId), privatePeers: [] });
  const row = store.data.authorizationRevocations[0];
  row.archiveDirectories = Object.values(store.data.conversations).map(value => value.directory);
  store.save();
  return structuredClone(row);
}
function patchFs(t, key, implementation) {
  const original = fs[key];
  fs[key] = implementation(original); syncBuiltinESMExports();
  t.after(() => { fs[key] = original; syncBuiltinESMExports(); });
  return () => { fs[key] = original; syncBuiltinESMExports(); };
}

test('copy relocates owned paths and writes only the new archive while preserving external destinations and owner documents', t => {
  const folder = fixture(t), source = folder('source'), home = folder('home'), target = folder('target'), external = folder('external-records');
  const store = archive(source), originalFile = archiveFile(store);
  store.configure(accountId, { ...store.settings(accountId), privatePeers: [peerId, 'external-friend'] });
  store.setConversationSettings(accountId, 'private', 'external-friend', { ...store.conversationSettings(accountId, 'private', 'external-friend'), recordsPath: external });
  const userDocument = path.join(source, 'workspace/owner.json'), userBytes = JSON.stringify({ path: path.join(source, 'workspace/user-choice'), text: source });
  fs.mkdirSync(path.dirname(userDocument), { recursive: true }); fs.writeFileSync(userDocument, userBytes);
  const before = fs.readFileSync(originalFile);
  plan(home, source, target, store.data.storeId);
  const resolved = resolveDataRoot(home);
  assert.equal(resolved.source, 'copied'); assert.equal(resolved.storeId, store.data.storeId);
  const copied = new StateStore(target);
  assert.equal(copied.storageSettings().workspacePath, path.join(target, 'workspace'));
  assert.equal(copied.storageSettings().recordsPath, path.join(target, 'storage/conversations'));
  assert.equal(copied.conversationSettings(accountId, 'private', 'external-friend').recordsPath, external);
  assert.equal(fs.readFileSync(path.join(target, 'workspace/owner.json'), 'utf8'), userBytes);
  const own = [...copied.views.values()].find(view => view.peerId === peerId), file = path.join(copied.data.conversations[own.key].directory, 'conversation.json');
  assert(file.startsWith(target + path.sep));
  copied.remember('audit-new', 20000, null, { accountId, message: { ...scope, id: 'synthetic-message', text: 'new content' } });
  assert.equal(json(file).seen['audit-new'], 20000); assert(fs.readFileSync(originalFile).equals(before));
  assert.equal(copied.history(accountId, 'private', peerId)[0].text, 'new content');
  assert.equal(readLocation(home).storeId, store.data.storeId);
});

test('copy from the default bootstrap never copies its pending pointer back into the new root', t => {
  const folder = fixture(t), home = folder('home'), target = folder('target'), store = archive(home);
  plan(home, home, target, store.data.storeId);
  assert.equal(resolveDataRoot(home).source, 'copied');
  assert.equal(readLocation(target), undefined);
  assert.equal(readWorkspaceLocation(target), target);
  assert.equal(readWorkspaceLocation(home), target);
  assert.equal(new StateStore(target).data.storeId, store.data.storeId);
});

test('copy refuses a live source writer and leaves its bytes and pending pointer origin intact', t => {
  const folder = fixture(t), home = folder('home'), source = folder('source'), target = folder('target'), store = archive(source);
  const before = fs.readFileSync(store.file); plan(home, source, target, store.data.storeId);
  const lock = acquireLock(source);
  try {
    const result = resolveDataRoot(home);
    assert.equal(result.source, 'failed'); assert.equal(result.root, source);
    assert.equal(readLocation(home).root, source); assert(fs.readFileSync(store.file).equals(before));
    assert.deepEqual(fs.readdirSync(target), []);
  } finally { lock.release(); }
});

test('copy keeps source and destination exclusively owned during file publication', t => {
  const folder = fixture(t), source = folder('source'), home = folder('home'), target = folder('target'), store = archive(source);
  plan(home, source, target, store.data.storeId);
  let inspected = false;
  patchFs(t, 'readSync', original => (...args) => {
    if (!inspected) {
      inspected = true;
      assert.throws(() => acquireLock(source), { code: 'OWNER_BUSY' });
      assert.throws(() => acquireLock(target), { code: 'OWNER_BUSY' });
    }
    return original(...args);
  });
  assert.equal(resolveDataRoot(home).source, 'copied'); assert.equal(inspected, true);
  const lock = acquireLock(target); lock.release();
});

test('copy aborts when a source directory is replaced by a junction after enumeration', t => {
  const folder = fixture(t), source = folder('source'), home = folder('home'), target = folder('target');
  const outside = folder('outside'), store = archive(source);
  const probe = path.join(source, 'probe'), moved = path.join(source, 'probe.original');
  fs.mkdirSync(probe); fs.writeFileSync(path.join(probe, 'benign.json'), '{"ok":true}');
  fs.writeFileSync(path.join(outside, 'benign.json'), 'must never enter the copied data root');
  plan(home, source, target, store.data.storeId);
  let swapped = false;
  patchFs(t, 'readdirSync', original => (directory, options) => {
    const entries = original(directory, options);
    if (!swapped && path.resolve(String(directory)) === probe) {
      swapped = true;
      fs.renameSync(probe, moved);
      fs.symlinkSync(outside, probe, 'junction');
    }
    return entries;
  });
  try {
    const result = resolveDataRoot(home);
    assert.equal(swapped, true);
    assert.equal(result.source, 'failed');
    assert.equal(readLocation(home).root, source);
    assert.equal(fs.existsSync(path.join(target, 'probe', 'benign.json')), false);
    assert.equal(fs.existsSync(path.join(target, 'probe', 'sentinel.secret')), false);
    assert.equal(fs.readFileSync(path.join(outside, 'benign.json'), 'utf8'), 'must never enter the copied data root');
  } finally {
    if (swapped) {
      fs.rmSync(probe, { recursive: true, force: true });
      fs.renameSync(moved, probe);
    }
  }
});

test('copy refuses a source file replaced by a link between lstat and open', t => {
  const folder = fixture(t), source = folder('source'), home = folder('home'), target = folder('target'), outside = folder('outside');
  const store = archive(source), victim = path.join(source, 'source-note.json'), moved = path.join(source, 'source-note.original');
  fs.writeFileSync(victim, '{"owned":true}'); fs.writeFileSync(path.join(outside, 'source-note.json'), 'foreign private bytes');
  plan(home, source, target, store.data.storeId);
  let swapped = false;
  patchFs(t, 'openSync', original => (file, flags, ...rest) => {
    if (!swapped && path.resolve(String(file)) === victim && flags === (fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0))) {
      swapped = true; fs.renameSync(victim, moved); fs.symlinkSync(path.join(outside, 'source-note.json'), victim, 'file');
    }
    return original(file, flags, ...rest);
  });
  try {
    const result = resolveDataRoot(home);
    assert.equal(swapped, true); assert.equal(result.source, 'failed');
    assert.equal(readLocation(home).root, source);
    assert.equal(fs.existsSync(path.join(target, 'source-note.json')), false);
    assert.equal(fs.readFileSync(path.join(outside, 'source-note.json'), 'utf8'), 'foreign private bytes');
  } finally {
    if (swapped) { fs.rmSync(victim, { force: true }); fs.renameSync(moved, victim); }
  }
});

test('copy publishes a complete staging directory atomically when the target becomes a junction at commit', t => {
  const folder = fixture(t), source = folder('source'), home = folder('home'), target = folder('target'), outside = folder('outside');
  const store = archive(source); plan(home, source, target, store.data.storeId); let swapped = false;
  patchFs(t, 'renameSync', original => (from, to) => {
    const result = original(from, to);
    if (!swapped && from === target && path.basename(to).includes('.wechat-old-')) {
      swapped = true;
      fs.symlinkSync(outside, target, 'junction');
    }
    return result;
  });
  const result = resolveDataRoot(home);
  assert.equal(swapped, true);
  assert.equal(result.source, 'failed', 'an occupied target path must fail rather than replace an unexpected reparse point');
  assert.equal(readLocation(home).root, source);
  assert(fs.lstatSync(target).isSymbolicLink());
  assert.equal(fs.existsSync(path.join(outside, 'config.yaml')), false);
  assert.equal(fs.existsSync(path.join(outside, 'owner.lock')), false);
  assert.equal(fs.readFileSync(store.file).toString().includes('synthetic private content'), false);
  const backups = fs.readdirSync(path.dirname(target)).filter(name => name.includes('.wechat-old-'));
  assert.equal(backups.length, 1);
  assert.deepEqual(fs.readdirSync(path.join(path.dirname(target), backups[0])), []);
});

test('copy verifies its parent chain after staging creation before copying private files', t => {
  const folder = fixture(t), source = folder('source'), home = folder('home'), parent = folder('target-parent');
  const target = path.join(parent, 'target'), outside = folder('outside'), detached = path.join(path.dirname(parent), 'detached-parent');
  fs.mkdirSync(target); const store = archive(source); plan(home, source, target, store.data.storeId);
  let swapped = false;
  patchFs(t, 'mkdtempSync', original => value => {
    const stage = original(value);
    if (!swapped && path.dirname(value) === parent) {
      swapped = true;
      fs.renameSync(parent, detached);
      fs.symlinkSync(outside, parent, 'junction');
    }
    return stage;
  });
  const result = resolveDataRoot(home);
  assert.equal(swapped, true); assert.equal(result.source, 'failed');
  assert.equal(readLocation(home).root, source);
  assert.deepEqual(fs.readdirSync(outside), []);
  assert.equal(fs.readFileSync(store.file).toString().includes('synthetic private content'), false);
});

test('copy rejects a target which became another account after planning, without overwriting a byte', t => {
  const folder = fixture(t), source = folder('source'), home = folder('home'), target = folder('target'), store = archive(source);
  plan(home, source, target, store.data.storeId);
  const other = new StateStore(target); other.configure('other-account', { ...other.settings('other-account'), privatePeers: ['other-friend'] });
  const before = [fs.readFileSync(other.file), fs.readFileSync(other.config.file)];
  assert.equal(resolveDataRoot(home).source, 'failed');
  assert(fs.readFileSync(other.file).equals(before[0])); assert(fs.readFileSync(other.config.file).equals(before[1]));
  assert.equal(readLocation(home).root, source); assert.equal(fs.existsSync(path.join(target, 'owner.lock')), false);
});

test('failed staging leaves source and existing empty target unchanged', t => {
  const folder = fixture(t), source = folder('source'), home = folder('home'), target = folder('target'), store = archive(source);
  plan(home, source, target, store.data.storeId);
  const before = fs.readFileSync(store.file);
  const restore = patchFs(t, 'readSync', () => () => { throw Object.assign(Error('synthetic copy failure'), { code: 'EIO' }); });
  assert.equal(resolveDataRoot(home).source, 'failed');
  restore();
  assert.equal(readLocation(home).root, source); assert(fs.readFileSync(store.file).equals(before));
  assert.deepEqual(fs.readdirSync(target), []);
  assert.equal(fs.readdirSync(path.dirname(target)).some(name => name.includes('.wechat-copy-')), false);
});

test('failed pointer publication preserves the completed independent copy and keeps using the original', t => {
  const folder = fixture(t), source = folder('source'), home = folder('home'), target = folder('target'), store = archive(source);
  plan(home, source, target, store.data.storeId);
  let failOnce = true;
  patchFs(t, 'renameSync', original => (from, to) => {
    if (to === path.join(home, 'location.json') && failOnce) { failOnce = false; throw Object.assign(Error('synthetic pointer failure'), { code: 'EIO' }); }
    return original(from, to);
  });
  assert.equal(resolveDataRoot(home).source, 'failed');
  assert.equal(readLocation(home).root, source);
  const copy = new StateStore(target);
  assert.equal(copy.data.storeId, store.data.storeId); assert.equal(copy.storageSettings().recordsPath, path.join(target, 'storage/conversations'));
});

test('cleanup index failure leaves the referenced archive readable so restart can finish the durable denial', t => {
  const folder = fixture(t), store = archive(folder('root')), file = archiveFile(store), row = revoked(store);
  let failOnce = true;
  const restore = patchFs(t, 'renameSync', original => (from, to) => {
    if (to === store.file && failOnce) { failOnce = false; throw Object.assign(Error('synthetic index failure'), { code: 'EIO' }); }
    return original(from, to);
  });
  assert.throws(() => purgeConversationData(purgeChannel(store), [row]), { code: 'STATE_WRITE_FAILED' });
  restore();
  assert.equal(fs.existsSync(file), true); assert.equal(Object.keys(json(store.file).conversations).length, 1);
  const restarted = new StateStore(store.root);
  assert.equal(restarted.data.authorizationRevocations.length, 1);
  purgeConversationData(purgeChannel(restarted), restarted.data.authorizationRevocations);
  assert.equal(fs.existsSync(file), false); assert.equal(Object.keys(json(store.file).conversations).length, 0);
  assert.equal(new StateStore(store.root).views.size, 0);
});

test('cleanup unlink failure keeps durable provenance and no dangling index reference, so restart can retry', t => {
  const folder = fixture(t), store = archive(folder('root')), file = archiveFile(store), row = revoked(store);
  const restore = patchFs(t, 'unlinkSync', original => target => {
    if (target === file) throw Object.assign(Error('synthetic archive busy'), { code: 'EACCES' });
    return original(target);
  });
  assert.throws(() => purgeConversationData(purgeChannel(store), [row]), { code: 'EACCES' }); restore();
  assert.equal(Object.keys(json(store.file).conversations).length, 0); assert.equal(fs.existsSync(file), true);
  const restarted = new StateStore(store.root);
  assert.equal(restarted.data.authorizationRevocations[0].archiveDirectories.length, 1);
  purgeConversationData(purgeChannel(restarted), restarted.data.authorizationRevocations);
  assert.equal(fs.existsSync(file), false);
});

test('an unrelated missing conversation remains an error instead of being reset', t => {
  const folder = fixture(t), store = archive(folder('root')), file = archiveFile(store);
  fs.unlinkSync(file);
  assert.throws(() => new StateStore(store.root), { code: 'STATE_INVALID' });
});

test('another bootstrap cannot recover a prepared transaction belonging to a live root writer', t => {
  const folder = fixture(t), store = archive(folder('root')), bootstrap = folder('bootstrap');
  writeLocation(bootstrap, { root: store.root, storeId: store.data.storeId });
  const writer = acquireLock(store.root), boot = acquireLock(bootstrap);
  let observed = false;
  const restore = patchFs(t, 'renameSync', original => (from, to) => {
    original(from, to);
    if (to !== store.file || observed) return;
    observed = true;
    const journal = fs.readFileSync(path.join(store.root, 'storage/state/config-transaction.json'));
    assert.equal(json(store.file).authorizationRevocations.length, 1);
    assert.throws(() => readWorkspaceLocation(bootstrap), { code: 'OWNER_BUSY' });
    assert(fs.readFileSync(path.join(store.root, 'storage/state/config-transaction.json')).equals(journal));
  });
  try { store.configure(accountId, { ...store.settings(accountId), privatePeers: [] }); }
  finally { restore(); boot.release(); writer.release(); }
  assert.equal(observed, true);
  assert.equal(json(store.file).authorizationRevocations.length, 1);
  assert.deepEqual(yaml(store.config.file).accounts[accountId].privatePeers, []);
  assert.equal(readWorkspaceLocation(bootstrap), store.root);
});

test('an abandoned prepared configuration is still recovered under temporary root ownership', t => {
  const folder = fixture(t), store = archive(folder('root')), bootstrap = folder('bootstrap');
  writeLocation(bootstrap, { root: store.root, storeId: store.data.storeId });
  const before = fs.readFileSync(store.file), modified = { ...json(store.file), authorizationRevocations: [scope] }, after = Buffer.from(JSON.stringify(modified));
  fs.writeFileSync(store.file, after);
  fs.writeFileSync(path.join(store.root, 'storage/state/config-transaction.json'), JSON.stringify({ version: 1, phase: 'prepared', entries: [
    { path: path.relative(store.root, store.file), before: before.toString('base64'), after: after.toString('base64') },
  ] }));
  assert.equal(readWorkspaceLocation(bootstrap), store.root);
  assert(fs.readFileSync(store.file).equals(before));
  const lock = acquireLock(store.root); lock.release();
});

test('existing migration can validate its already owned root and keeps external record paths supported', t => {
  const folder = fixture(t), bootstrap = folder('bootstrap'), source = folder('source'), target = folder('target'), store = archive(source);
  fs.mkdirSync(path.join(source, 'workspace'), { recursive: true }); writeLocation(bootstrap, { root: source, storeId: store.data.storeId });
  const lock = acquireLock(source);
  try { const migration = migrateWorkspaceRoot({ bootstrap, store, targetRoot: target }); migration.commit(); }
  finally { lock.release(); }
  assert.equal(readWorkspaceLocation(bootstrap), target);
});

test('persona library encoding writes only referenced prompts and preserves real external-edit detection', t => {
  const folder = fixture(t), store = new StateStore(folder('root'));
  store.createPersona({ name: 'Audit persona', persona: { name: 'Audit persona', aliases: [], prompt: 'synthetic private profile' } });
  const data = yaml(store.config.file), active = data.personas.find(entry => entry.id === data.activePersonaId);
  assert.equal(data.persona.promptFile, active.persona.promptFile);
  assert.equal(fs.existsSync(path.join(store.root, 'prompts/personas/default/prompt')), false);
  const references = new Set();
  const collect = value => {
    if (!value || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (key.endsWith('File') && typeof item === 'string') references.add(path.resolve(store.root, item));
      else collect(item);
    }
  };
  collect(data);
  assert.deepEqual(new Set(store.config.promptSignatures.keys()), references);
  store.setModelConfig({ ...store.modelConfig(), maxTokens: 4096 });
  assert.equal(new StateStore(store.root).persona().prompt, 'synthetic private profile');
  fs.writeFileSync(path.resolve(store.root, active.persona.promptFile), 'owner edit');
  assert.throws(() => store.setModelConfig({ ...store.modelConfig(), maxTokens: 8192 }), { code: 'CONFIG_CHANGED' });
});
