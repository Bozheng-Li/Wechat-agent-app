import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { rolldown } from 'rolldown';
import { discoverEvaluationRoots } from './settings-paths.mjs';

const projectRoot = path.resolve(import.meta.dirname, '../..');
const arg = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);
const hashFile = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const { credentialRoot, dataRoot } = discoverEvaluationRoots({
  explicitHome: arg('data-home') || process.env.WECHAT_APP_HOME,
  defaultHome: path.join(process.env.APPDATA || os.homedir(), 'dsh-Wechat-app'),
  readPointer(directory) {
    const file = path.join(directory, 'location.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  },
});
const outParent = path.join(projectRoot, 'artifacts', 'hana-methods-ab');
fs.mkdirSync(outParent, { recursive: true });
const outDir = fs.mkdtempSync(path.join(outParent, new Date().toISOString().replace(/[:.]/g, '-') + '-'));
const input = path.join(projectRoot, process.argv.includes('--verify') ? 'experiments/hana-methods/verify.mjs' : 'experiments/hana-methods/run.mjs');
const build = await rolldown({ input, platform: 'node', resolve: { alias: { '@napcat-wechat/protocol': path.join(projectRoot, 'backend/wechat/types.ts') } } });
try {
  const result = await build.write({ file: path.join(outDir, 'runner.mjs'), format: 'esm', sourcemap: false });
  const sourceFiles = new Set(result.output.flatMap(chunk => chunk.type === 'chunk' ? chunk.moduleIds : []).filter(file => !file.includes('\0') && fs.existsSync(file) && fs.statSync(file).isFile()));
  const promptDir = path.join(projectRoot, 'prompts');
  function collect(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) collect(file); else if (entry.isFile()) sourceFiles.add(file);
    }
  }
  collect(promptDir);
  fs.writeFileSync(path.join(outDir, 'source-manifest.json'), JSON.stringify({ createdAt: new Date().toISOString(),
    sourceFiles: Object.fromEntries([...sourceFiles].sort().map(file => [path.relative(projectRoot, file).replaceAll('\\', '/'), hashFile(file)])),
    casesHash: hashFile(path.resolve(projectRoot, arg('case-file') || 'experiments/hana-methods/cases.json')),
    templateHash: hashFile(path.join(projectRoot, 'experiments/hana-methods/template.md')) }, null, 2) + '\n');
} finally { await build.close(); }
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const commandArgs = [path.join(projectRoot, 'experiments/hana-methods/launch.cjs'),
  '--project-root=' + projectRoot, '--data-root=' + dataRoot, '--credential-root=' + credentialRoot, '--out=' + outDir,
  ...process.argv.slice(2).filter(value => !value.startsWith('--data-home='))];
console.log('Evaluation output: ' + outDir);
const child = spawn(createRequire(import.meta.url)('electron'), commandArgs, { cwd: projectRoot, env, windowsHide: true, stdio: 'inherit' });
child.once('error', error => { console.error(error.message); process.exitCode = 1; });
child.once('exit', (code, signal) => { process.exitCode = signal || code == null ? 1 : code; });
