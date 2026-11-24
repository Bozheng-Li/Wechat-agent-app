import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseDocument } from 'yaml';
import { atomicBytes } from './atomic-text.mjs';
import { acquireLock } from './locks.mjs';
import { withinDirectory, sameDirectory } from './paths.mjs';
import { recoverConfigurationTransaction } from '../config/transaction.mjs';
import { ChannelError } from '../../shared/contracts.mjs';

const MAX_BYTES = 8 * 1024 * 1024 * 1024;
const invalid = message => new ChannelError('DATA_ROOT_COPY_INVALID', message);

function plain(file) {
  for (let current = path.resolve(file); ; current = path.dirname(current)) {
    try {
      if (fs.lstatSync(current).isSymbolicLink()) throw invalid('数据目录包含重定向链接，请选择普通文件夹');
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (path.dirname(current) === current) break;
  }
}

function directoryIdentity(directory) {
  const root = path.resolve(directory), identities = [];
  for (let current = root; ; current = path.dirname(current)) {
    const stat = fs.lstatSync(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw invalid('复制目标路径包含重定向或非文件夹');
    identities.push({ path: current, dev: stat.dev, ino: stat.ino });
    if (path.dirname(current) === current) break;
  }
  return identities;
}

function assertTargetDirectory(root, identity, relative = '') {
  const check = (directory, expected) => {
    let stat;
    try { stat = fs.lstatSync(directory); } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
    if (!stat.isDirectory() || stat.isSymbolicLink() || expected && (stat.dev !== expected.dev || stat.ino !== expected.ino))
      throw invalid('复制目标目录在操作期间被替换或重定向，已停止发布');
    return true;
  };
  if (!check(root, identity[0])) throw invalid('复制目标目录已消失，已停止发布');
  for (const ancestor of identity.slice(1)) if (!check(ancestor.path, ancestor))
    throw invalid('复制目标父目录已消失，已停止发布');
  let current = root;
  for (const segment of relative.split(/[\\/]/u).filter(Boolean)) {
    current = path.join(current, segment);
    if (!check(current)) return;
  }
}

function sameFileIdentity(left, right) {
  return left.dev === right.dev && left.ino === right.ino;
}
function sameFileSnapshot(left, right) {
  return sameFileIdentity(left, right) && left.size === right.size && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs;
}

function assertSourceDirectory(directory, sourceReal, sourceAncestors, expected) {
  // The instance lock coordinates app writers; inode/realpath checks also fail
  // closed if another same-user process replaces a source path during the walk.
  for (const ancestor of sourceAncestors) {
    const current = fs.lstatSync(ancestor.path);
    if (!current.isDirectory() || current.isSymbolicLink() || !sameFileIdentity(current, ancestor))
      throw invalid('复制源目录在读取期间被替换或重定向，已停止复制');
  }
  const current = fs.lstatSync(directory), real = fs.realpathSync(directory);
  if (!current.isDirectory() || current.isSymbolicLink() || !sameFileIdentity(current, expected) || !withinDirectory(sourceReal, real))
    throw invalid('复制源目录在读取期间被替换或重定向，已停止复制');
}

function copyRegularFile(input, output, observed, sourceReal, maxBytes) {
  const real = fs.realpathSync(input);
  if (!withinDirectory(sourceReal, real)) throw invalid('复制源文件已重定向到数据目录之外');
  const current = fs.lstatSync(input);
  if (!current.isFile() || current.isSymbolicLink() || !sameFileIdentity(current, observed))
    throw invalid('复制源文件在读取前被替换或重定向');
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  // O_NOFOLLOW is available on POSIX; on platforms without it, fstat must still
  // match the lstat snapshot before a byte is copied, so a swapped reparse point fails closed.
  const sourceFd = fs.openSync(input, flags);
  let targetFd;
  try {
    const opened = fs.fstatSync(sourceFd);
    if (!opened.isFile() || !sameFileSnapshot(opened, observed) || opened.size > maxBytes)
      throw invalid('复制源文件在打开时发生变化或超过大小限制');
    const size = opened.size, buffer = Buffer.allocUnsafe(Math.min(1024 * 1024, Math.max(1, size)));
    targetFd = fs.openSync(output, 'wx', 0o600);
    let offset = 0;
    while (offset < size) {
      const wanted = Math.min(buffer.length, size - offset);
      const count = fs.readSync(sourceFd, buffer, 0, wanted, offset);
      if (!count) throw invalid('复制源文件在读取时被截断');
      let written = 0;
      while (written < count) {
        const amount = fs.writeSync(targetFd, buffer, written, count - written);
        if (!amount) throw invalid('复制目标文件写入未推进');
        written += amount;
      }
      offset += count;
    }
    // Detect growth and in-place changes while copying; the staged tree is thrown
    // away if the bytes no longer correspond to the initially checked file.
    const extra = Buffer.alloc(1);
    if (fs.readSync(sourceFd, extra, 0, 1, size) !== 0) throw invalid('复制源文件在读取时增长');
    const after = fs.fstatSync(sourceFd);
    if (!sameFileSnapshot(opened, after))
      throw invalid('复制源文件在读取期间被修改');
    return size;
  } finally {
    if (targetFd !== undefined) fs.closeSync(targetFd);
    fs.closeSync(sourceFd);
  }
}

function copyTree(source, target, skip, sourceAncestors, sourceReal) {
  let bytes = 0;
  const pending = [[source, target, sourceAncestors[0], 0]];
  while (pending.length) {
    const [from, to, identity, depth] = pending.pop();
    // Keep the historical recursion bound even though traversal itself is iterative.
    if (depth > 64) throw invalid('目录层级过深，已停止复制');
    assertSourceDirectory(from, sourceReal, sourceAncestors, identity);
    const directorySnapshot = fs.lstatSync(from);
    fs.mkdirSync(to, { recursive: true, mode: 0o700 });
    const entries = fs.readdirSync(from, { withFileTypes: true });
    // Dirents are only a snapshot; a directory can be replaced after readdir.
    // Re-check the opened path and every source ancestor before using those names.
    assertSourceDirectory(from, sourceReal, sourceAncestors, identity);
    for (const entry of entries) {
      if (skip(entry.name, depth)) continue;
      const input = path.join(from, entry.name), output = path.join(to, entry.name);
      const observed = fs.lstatSync(input);
      if (observed.isSymbolicLink()) continue;
      const real = fs.realpathSync(input);
      if (!withinDirectory(sourceReal, real)) throw invalid('复制源条目已重定向到数据目录之外');
      if (observed.isDirectory()) {
        const after = fs.lstatSync(input);
        if (after.isSymbolicLink() || !after.isDirectory() || !sameFileIdentity(after, observed))
          throw invalid('复制源子目录在遍历期间被替换');
        pending.push([input, output, observed, depth + 1]);
      } else if (observed.isFile()) {
        const remaining = MAX_BYTES - bytes;
        if (observed.size > remaining) throw new ChannelError('DATA_ROOT_TOO_LARGE', '数据目录超过 8 GB，已停止复制');
        bytes += copyRegularFile(input, output, observed, sourceReal, remaining);
        if (bytes > MAX_BYTES) throw new ChannelError('DATA_ROOT_TOO_LARGE', '数据目录超过 8 GB，已停止复制');
      } else throw invalid('源数据包含非常规文件，已停止复制');
    }
    const afterDirectory = fs.lstatSync(from);
    if (!sameFileSnapshot(directorySnapshot, afterDirectory)) throw invalid('复制源目录在遍历期间被修改');
  }
}

function publishStagingDirectory(stage, target, targetIdentity, targetLock, preparedLock) {
  assertTargetDirectory(target, targetIdentity);
  const before = fs.readdirSync(target);
  if (before.length !== 1 || before[0] !== 'owner.lock' ||
      JSON.parse(fs.readFileSync(path.join(target, 'owner.lock'), 'utf8')).token !== JSON.parse(fs.readFileSync(preparedLock.file, 'utf8')).token)
    throw new ChannelError('DATA_ROOT_TARGET_NOT_EMPTY', '复制目标目录在准备期间发生变化，已保留原内容');

  const backup = path.join(path.dirname(target), `.${path.basename(target)}.wechat-old-${randomUUID()}`);
  fs.renameSync(target, backup);
  let originalMoved = true, originalIdentity;
  try {
    const moved = fs.lstatSync(backup);
    originalIdentity = moved;
    if (!moved.isDirectory() || moved.isSymbolicLink() || moved.dev !== targetIdentity[0].dev || moved.ino !== targetIdentity[0].ino)
      throw invalid('复制目标在发布期间被替换，已停止发布');
    const names = fs.readdirSync(backup);
    if (names.length !== 1 || names[0] !== 'owner.lock')
      throw new ChannelError('DATA_ROOT_TARGET_NOT_EMPTY', '复制目标在准备期间新增了内容，已保留原目录');
    try {
      fs.lstatSync(target);
      throw new ChannelError('DATA_ROOT_TARGET_NOT_EMPTY', '复制目标发布路径被其他操作占用，已保留原目录');
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    // Rename publishes the already complete tree as a directory entry; unlike
    // per-file copying, it never opens a child through a swapped junction.
    // Publish only after the complete staging tree occupies the destination name.
    // Mark the old empty target as moved before retargeting the lock: if retarget
    // fails, the original root remains preserved at backup and the old pointer
    // stays authoritative, rather than pretending the copy was committed.
    fs.renameSync(stage, target);
    originalMoved = false;
    targetLock.retarget(target, preparedLock);
    try { fs.unlinkSync(path.join(backup, 'owner.lock')); fs.rmdirSync(backup); } catch { /* Keep a recoverable empty old root. */ }
  } catch (error) {
    if (originalMoved) {
      let restored = false;
      try { fs.lstatSync(target); }
      catch (missing) {
        if (missing.code === 'ENOENT') {
          try { fs.renameSync(backup, target); restored = true; }
          catch { /* Preserve the old root at its backup path if the name is contested. */ }
        }
      }
      if (!restored && originalIdentity?.isDirectory() && !originalIdentity.isSymbolicLink() &&
          originalIdentity.dev === targetIdentity[0].dev && originalIdentity.ino === targetIdentity[0].ino) {
        try { targetLock.retarget(backup, { identity: originalIdentity }); }
        catch { /* The verified original tree remains preserved for manual recovery. */ }
      }
    }
    throw error;
  }
}

function relocate(value, source, target, field = '') {
  if (Array.isArray(value)) return value.map(item => relocate(item, source, target, field));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) =>
    [key, relocate(item, source, target, key)]));
  if (typeof value !== 'string' || !path.isAbsolute(value) ||
      !/^(?:file|path|directory|folder)$|(?:Paths?|Director(?:y|ies))$/.test(field) || !withinDirectory(source, value)) return value;
  return path.join(target, path.relative(source, value));
}

function relocateManagedFiles(stage, source, target) {
  const configFile = path.join(stage, 'config.yaml'), stateFile = path.join(stage, 'storage/state/channel.json');
  let owner;
  if (fs.existsSync(configFile)) {
    const doc = parseDocument(fs.readFileSync(configFile, 'utf8'), { uniqueKeys: true, strict: true });
    if (doc.errors.length) throw invalid('原配置格式无效，未切换数据目录');
    const data = doc.toJS({ maxAliasCount: 20 });
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid('原配置格式无效，未切换数据目录');
    owner = data.ownerStoreId;
    for (const [key, value] of Object.entries(relocate(data, source, target))) doc.set(key, value);
    atomicBytes(configFile, doc.toString({ lineWidth: 0 }));
  }
  if (fs.existsSync(stateFile)) {
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    if (owner && state.storeId && state.storeId !== owner) throw invalid('原配置和状态归属不匹配，未切换数据目录');
    owner ??= state.storeId;
  }
  // Only application-owned JSON is rewritten. Owner documents inside workspace,
  // credential files and opaque uploads retain their original bytes.
  const storage = path.join(stage, 'storage'), pending = fs.existsSync(storage) ? [storage] : [];
  while (pending.length) for (const entry of fs.readdirSync(pending.pop(), { withFileTypes: true })) {
    const file = path.join(entry.parentPath, entry.name);
    if (entry.isDirectory()) { pending.push(file); continue; }
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    let value;
    try { value = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) {
      if (file === stateFile) throw error;
      continue;
    }
    if (file !== stateFile && (!owner || value?.ownerStoreId !== owner && value?.storeId !== owner)) continue;
    const next = relocate(value, source, target);
    if (JSON.stringify(next) !== JSON.stringify(value)) atomicBytes(file, JSON.stringify(next, null, 2) + '\n');
  }
  return typeof owner === 'string' ? owner : undefined;
}

/** Prepare a copy under exclusive ownership; publish the pointer only afterwards. */
export function copyDataRoot(source, target, { volatile, publish }) {
  source = path.resolve(source); target = path.resolve(target);
  plain(source); plain(target);
  if (withinDirectory(source, target) || withinDirectory(target, source))
    throw new ChannelError('DATA_ROOT_OVERLAP', '新数据目录与当前数据目录互相包含，已停止复制');
  const sourceAncestors = directoryIdentity(source), sourceReal = fs.realpathSync(source);
  const sourceLock = acquireLock(source);
  let targetLock, stage, stageIdentity;
  try {
    assertSourceDirectory(source, sourceReal, sourceAncestors, sourceAncestors[0]);
    recoverConfigurationTransaction(source);
    fs.mkdirSync(target, { recursive: true, mode: 0o700 });
    const targetIdentity = directoryIdentity(target);
    targetLock = acquireLock(target);
    assertTargetDirectory(target, targetIdentity);
    if (fs.readdirSync(target).some(name => name !== 'owner.lock'))
      throw new ChannelError('DATA_ROOT_TARGET_NOT_EMPTY', '复制需要独立的空文件夹，目标已有内容并已保留；可选择新文件夹或直接使用已有目录');
    assertTargetDirectory(target, targetIdentity);
    stage = fs.mkdtempSync(path.join(path.dirname(target), `.${path.basename(target)}.wechat-copy-`));
    stage = fs.realpathSync(stage);
    stageIdentity = fs.lstatSync(stage);
    assertTargetDirectory(target, targetIdentity);
    copyTree(source, stage, (name, depth) => volatile.has(name) || name === '.wechat-agent-write.lock' ||
      name === '.workspace-migration.lock' || depth === 0 && name === 'location.json', sourceAncestors, sourceReal);
    const storeId = relocateManagedFiles(stage, source, target);
    const preparedLock = targetLock.prepareRetarget(stage);
    assertTargetDirectory(target, targetIdentity);
    publishStagingDirectory(stage, target, targetIdentity, targetLock, preparedLock);
    stage = undefined;
    publish(storeId);
    return storeId;
  } finally {
    targetLock?.release(); sourceLock.release();
    if (stage) {
      try {
        const current = fs.lstatSync(stage);
        if (!current.isSymbolicLink() && current.isDirectory() && current.dev === stageIdentity.dev &&
            current.ino === stageIdentity.ino && sameDirectory(path.dirname(stage), path.dirname(target)))
          fs.rmSync(stage, { recursive: true, force: true });
      } catch { /* A retained staging copy must not turn a committed switch into a failure. */ }
    }
  }
}
