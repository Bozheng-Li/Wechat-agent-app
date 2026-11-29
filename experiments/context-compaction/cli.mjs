import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { rolldown } from 'rolldown';
import { discoverEvaluationRoots } from '../hana-methods/settings-paths.mjs';
import { buildCases } from './build-scenes.mjs';
import { makeHoldoutScenes } from './holdout-scenes.mjs';
const projectRoot = path.resolve(import.meta.dirname, '../..');
const arg = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);
const { dataRoot, credentialRoot } = discoverEvaluationRoots({ explicitHome: arg('data-home') || process.env.WECHAT_APP_HOME,
  defaultHome: path.join(process.env.APPDATA || os.homedir(), 'dsh-Wechat-app'),
  readPointer(root) { const file = path.join(root, 'location.json'); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; } });
const parent = path.join(projectRoot, 'artifacts/context-compaction-live'); fs.mkdirSync(parent, { recursive: true });
import { makeProbeScenes } from './probe-scenes.mjs';
const outDir = fs.mkdtempSync(path.join(parent, new Date().toISOString().replace(/[:.]/g, '-') + '-'));
const reuse = arg('cases-from');
let data;
if (process.argv.includes('--probe')) {
  data = makeProbeScenes();
  fs.writeFileSync(path.join(outDir, 'cases.json'), JSON.stringify(data, null, 2) + '\n');
} else if (process.argv.includes('--holdout')) {
  data = makeHoldoutScenes();
  fs.writeFileSync(path.join(outDir, 'cases.json'), JSON.stringify(data, null, 2) + '\n');
} else if (reuse) {
  const from = path.resolve(projectRoot, reuse), relative = path.relative(parent, from);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('只能复用本实验已冻结的场景');
  data = JSON.parse(fs.readFileSync(from, 'utf8'));
  const config = (await import('yaml')).parse(fs.readFileSync(path.join(dataRoot, 'config.yaml'), 'utf8'));
  for (const { localFile } of data.files.filter(row => row.localFile.endsWith('conversation.json'))) {
    const doc = JSON.parse(fs.readFileSync(localFile, 'utf8'));
    if (!config.accounts[doc.accountId]?.groups?.includes(doc.peerId)) throw new Error('原冻结群聊当前已撤销授权');
  }
  fs.copyFileSync(from, path.join(outDir, 'cases.json'));
} else data = buildCases(dataRoot, path.join(outDir, 'cases.json'));
const build = await rolldown({ input: path.join(projectRoot, 'experiments/context-compaction/live.mjs'), platform: 'node',
  resolve: { alias: { '@napcat-wechat/protocol': path.join(projectRoot, 'backend/wechat/types.ts') } } });
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
try {
  const result = await build.write({ file: path.join(outDir, 'runner.mjs'), format: 'esm' });
  const files = new Set(result.output.flatMap(chunk => chunk.type === 'chunk' ? chunk.moduleIds : []).filter(file => !file.includes('\0') && fs.existsSync(file) && fs.statSync(file).isFile()));
  for (const relative of ['experiments/context-compaction/cli.mjs', 'experiments/context-compaction/holdout-scenes.mjs',
    'experiments/context-compaction/holdout-rubric.md', 'experiments/context-compaction/blind-live.mjs', 'experiments/context-compaction/analyze-live.mjs'])
    files.add(path.join(projectRoot, relative));
  function collect(directory) { for (const e of fs.readdirSync(directory, { withFileTypes: true })) { const f = path.join(directory, e.name); if (e.isDirectory()) collect(f); else if (e.isFile()) files.add(f); } }
  collect(path.join(projectRoot, 'prompts'));
  fs.writeFileSync(path.join(outDir, 'source-manifest.json'), JSON.stringify({ at: new Date().toISOString(),
    sourceFiles: Object.fromEntries([...files].sort().map(file => [path.relative(projectRoot, file).replaceAll('\\', '/'), sha(file)])),
    casesHash: sha(path.join(outDir, 'cases.json')) }, null, 2) + '\n');
} finally { await build.close(); }
console.log(JSON.stringify({ output: outDir, scenarios: data.cases.map(c => ({ id: c.id, bodyChars: c.documents.reduce((sum, doc) => sum + doc.body.length, 0), memoryChars: c.memory.length })) }));
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(createRequire(import.meta.url)('electron'), [path.join(projectRoot, 'experiments/context-compaction/launch.cjs'),
  '--project-root=' + projectRoot, '--data-root=' + dataRoot, '--credential-root=' + credentialRoot, '--out=' + outDir,
  ...process.argv.slice(2).filter(value => !value.startsWith('--data-home='))], { cwd: projectRoot, env, windowsHide: true, stdio: 'inherit' });
child.once('error', error => { console.error(error.message); process.exitCode = 1; });
child.once('exit', (code, signal) => { process.exitCode = signal || code == null ? 1 : code; });
