import path from 'node:path';

/** Mirrors desktop dataHome selection without executing pointer migration or constructing stores. */
export function discoverEvaluationRoots({ explicitHome, defaultHome, readPointer }) {
  const absolute = value => {
    if (typeof value !== 'string' || !path.isAbsolute(value)) throw new Error('数据目录需要绝对路径');
    return path.resolve(value);
  };
  const pointerOf = root => {
    const pointer = readPointer(root);
    if (!pointer) return null;
    if (pointer.pending) throw new Error('数据目录有待处理迁移，评测不会执行迁移');
    return { ...pointer, root: absolute(pointer.root) };
  };
  const initial = absolute(explicitHome || defaultHome);
  // Explicit home bypasses the desktop's outer pointer; the runtime still follows its workspace pointer.
  const outer = explicitHome ? null : pointerOf(initial);
  const credentialRoot = outer?.root || initial;
  let dataRoot = credentialRoot;
  const seen = new Set();
  for (let depth = 0; depth < 8; depth++) {
    const key = dataRoot.toLowerCase();
    if (seen.has(key)) throw new Error('数据位置指针存在循环');
    seen.add(key);
    const pointer = pointerOf(dataRoot);
    if (!pointer || pointer.root.toLowerCase() === key) return { credentialRoot, dataRoot };
    dataRoot = pointer.root;
  }
  throw new Error('数据位置指针层级过多');
}
