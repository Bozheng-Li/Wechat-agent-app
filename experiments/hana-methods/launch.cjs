const { app, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const arg = name => process.argv.find(value => value.startsWith('--' + name + '='))?.slice(name.length + 3);
const projectRoot = arg('project-root');
const dataRoot = arg('data-root');
const outDir = arg('out');
if (![projectRoot, dataRoot, outDir].every(value => value && path.isAbsolute(value))) throw new Error('评测需要明确的绝对路径');
if (!outDir.startsWith(path.join(projectRoot, 'artifacts', 'hana-methods-ab') + path.sep)) throw new Error('输出目录不属于本次试验');
fs.mkdirSync(outDir, { recursive: true });
const profile = path.join(outDir, 'electron-profile');
fs.mkdirSync(profile, { recursive: true });
// Keep the user's encrypted OSCrypt state available in an isolated profile when present.
// No account files, cookies, credentials directory or chat archives are copied.
const credentialRoot = arg('credential-root') || dataRoot;
const cryptoState = path.join(credentialRoot, 'Local State');
if (fs.existsSync(cryptoState)) fs.copyFileSync(cryptoState, path.join(profile, 'Local State'));
app.setPath('userData', profile);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-background-networking');
const log = line => {
  const text = typeof line === 'string' ? line : JSON.stringify(line);
  fs.appendFileSync(path.join(outDir, 'process.log'), new Date().toISOString() + ' ' + text + '\n');
  process.stdout.write(text + '\n');
};
const originalConsole = console.log;
console.log = (...items) => log(items.join(' '));
const fail = error => { log({ event: 'fatal', code: error.code || error.name, message: String(error.message).slice(0, 500) }); app.exit(1); };
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
const keepAlive = setInterval(() => {}, 1000);
app.whenReady().then(async () => {
  require('../../desktop/network.cjs').installNetworkFetch();
  const { runExperiment } = await import(require('node:url').pathToFileURL(path.join(outDir, 'runner.mjs')).href);
  const ok = await runExperiment({ projectRoot, dataRoot, credentialRoot, outDir,
    decrypt: bytes => safeStorage.decryptString(bytes), encryptionAvailable: () => safeStorage.isEncryptionAvailable() });
  clearInterval(keepAlive);
  app.exit(ok ? 0 : 1);
}).catch(fail);
