const { app, safeStorage } = require('electron');
const fs = require('node:fs'), path = require('node:path');
const arg = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);
const projectRoot = arg('project-root'), dataRoot = arg('data-root'), credentialRoot = arg('credential-root'), outDir = arg('out');
if (![projectRoot, dataRoot, credentialRoot, outDir].every(value => value && path.isAbsolute(value))) throw new Error('需要明确绝对路径');
if (!outDir.startsWith(path.join(projectRoot, 'artifacts/context-compaction-live') + path.sep)) throw new Error('输出不在隔离试验目录');
const profile = path.join(outDir, 'electron-profile'); fs.mkdirSync(profile, { recursive: true });
const stateFile = path.join(credentialRoot, 'Local State');
if (fs.existsSync(stateFile)) fs.copyFileSync(stateFile, path.join(profile, 'Local State'));
app.setPath('userData', profile); app.disableHardwareAcceleration(); app.commandLine.appendSwitch('disable-background-networking');
const log = value => { const line = typeof value === 'string' ? value : JSON.stringify(value); fs.appendFileSync(path.join(outDir, 'process.log'), line + '\n'); process.stdout.write(line + '\n'); };
console.log = (...items) => log(items.join(' '));
const fail = error => { log({ event: 'fatal', code: error.code || error.name, message: String(error.message).slice(0, 500) }); app.exit(1); };
process.on('uncaughtException', fail); process.on('unhandledRejection', fail);
const keepAlive = setInterval(() => {}, 1000);
app.whenReady().then(async () => {
  require('../../desktop/network.cjs').installNetworkFetch();
  const { runExperiment } = await import(require('node:url').pathToFileURL(path.join(outDir, 'runner.mjs')).href);
  const okay = await runExperiment({ projectRoot, dataRoot, credentialRoot, outDir,
    decrypt: bytes => safeStorage.decryptString(bytes), encryptionAvailable: () => safeStorage.isEncryptionAvailable() });
  clearInterval(keepAlive); app.exit(okay ? 0 : 1);
}).catch(fail);
