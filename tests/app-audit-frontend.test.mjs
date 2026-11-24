import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { rolldown } from 'rolldown';

const root = path.resolve(import.meta.dirname, '..');
const fakeReact = `
const frames = new Map(); let current = null, pending = [];
export function useState(initial) {
  const frame = current, index = frame.stateIndex++;
  if (!(index in frame.states)) frame.states[index] = typeof initial === 'function' ? initial() : initial;
  return [frame.states[index], value => { frame.states[index] = typeof value === 'function' ? value(frame.states[index]) : value; }];
}
export function useRef(initial) { const frame = current, index = frame.refIndex++; return frame.refs[index] ||= { current: initial }; }
export function useMemo(factory) { return factory(); }
export function useEffect(run, deps) {
  const frame = current, index = frame.effectIndex++, old = frame.effects[index];
  const changed = !old || !deps || deps.length !== old.deps.length || deps.some((value, at) => value !== old.deps[at]);
  if (changed) pending.push(() => { old?.cleanup?.(); frame.effects[index] = { deps, cleanup: run() }; });
}
export function beginComponent(id) {
  const previous = current, frame = frames.get(id) || { states: [], refs: [], effects: [] };
  frame.stateIndex = 0; frame.refIndex = 0; frame.effectIndex = 0; frames.set(id, frame); current = frame;
  return () => { current = previous; };
}
export function flushEffects() { const jobs = pending; pending = []; for (const job of jobs) job(); }
export function reset() { for (const frame of frames.values()) for (const effect of frame.effects) effect?.cleanup?.(); frames.clear(); pending = []; }
export const Fragment = Symbol.for('fake.fragment');
export function jsx(type, props, key) { return { type, props: { ...(props || {}), ...(key === undefined ? {} : { key }) } }; }
export const jsxs = jsx;
export default { createElement: jsx };
`;

const fakePoll = `
const scheduled = [];
export function pollDelay(run) { const job = { run, cancelled: false }; scheduled.push(job); return { cancel() { job.cancelled = true; } }; }
export function stopPoll(handle) { handle?.cancel?.(); }
export async function flushPoll() { const job = scheduled.find(value => !value.cancelled); if (!job) throw Error('No scheduled poll'); job.cancelled = true; await job.run(); }
export function resetPoll() { scheduled.length = 0; }
`;
const fakeRpc = `export async function call(connection, endpoint, payload = {}, signal) { return typeof connection === 'function' ? connection(endpoint, payload, signal) : connection.rpc.call('wechat-agent', endpoint, payload, signal); }`;

const mocks = `
import { jsx, jsxs, Fragment } from 'fake-react';
export function splitLines(value) { return String(value || '').split(/[\\n,，;；]+/u).map(item => item.trim()).filter(Boolean); }
export function conversationKey(item) { return item.chatType + ':' + item.peerId; }
export function mergeConversations() { return []; }
export function peerId(item) { return item.peerId; }
export function peerType(item) { return item.chatType; }
export function useVisualMotion() { return {}; }
export function Button({ children, ...props }) { return jsx('button', { ...props, children }); }
export function PageHead({ children }) { return jsx('header', { children }); }
export function Notice() { return null; }
export function Back() { return null; }
export function Field({ label, children }) { return jsx('div', { children: [jsx('label', { children: label }), children] }); }
export function FormActions() { return null; }
export function WorkspaceTabs({ tabs, onChange }) { return jsxs('nav', { children: tabs.map(([id, label]) => jsx('button', { onClick: () => onChange(id), children: label }, id)) }); }
export function WorkspacePanels({ children }) { return jsx(Fragment, { children }); }
export function PersonaChat() { return null; }
export function Empty({ children }) { return jsx('div', { children }); }
export function Feedback() { return null; }
export function Tag({ children }) { return jsx('span', { children }); }
export function AutomationLink() { return null; }
export function CleanupControl() { return null; }
export function LoadingBar() { return null; }
export function ScheduleCountdown() { return null; }
export function Search() { return null; }
export function useWorkbench() { return globalThis.__auditWorkbenchState; }
export function formatTime(value) { return String(value ?? ''); }
export function localDate(value) { return String(value ?? ''); }
export function materialSourceKey(source) { return source.chatType + ':' + source.peerId; }
`;

let PersonaSettings, MomentsMaterialsPage, usePanel, useWorkbench, react, poll;
const build = await rolldown({
  input: 'virtual:frontend-audit',
  platform: 'node',
  plugins: [{
    name: 'frontend-audit-test-stubs',
    resolveId(id, importer) {
      if (id === 'virtual:frontend-audit') return id;
      if (id === 'react' || id === 'react/jsx-runtime') return 'fake-react';
      if (id === 'fake-react' || id === 'fake-poll' || id === 'fake-rpc') return id;
      if (id.endsWith('use-poll.mjs')) return 'fake-poll';
      if (id.endsWith('/shared/rpc.mjs')) return 'fake-rpc';
      if (id.includes('/hooks/use-workbench.mjs')) return path.basename(importer || '') === 'materials-page.jsx' ? 'audit-mocks' : null;
      if (id.includes('/shared/moments-materials.mjs')) return 'audit-mocks';
      if (id.includes('/shared/conversations.mjs') || id.includes('/shared/local-date.mjs')) return 'audit-mocks';
      if (id.includes('/components/button.jsx') || id.includes('/components/page-ui.jsx') || id.includes('/components/form-ui.jsx') ||
          id.includes('/components/workspace-tabs.jsx') || id.includes('/persona-chat.jsx') || id.includes('/components/workbench-ui.jsx') ||
          id.includes('/components/automation-link.jsx') || id.includes('/components/cleanup-control.jsx') || id.includes('/components/loading.jsx') ||
          id.includes('/components/schedule-countdown.jsx') || id.includes('/hooks/use-workbench.mjs') || id.includes('/components/visuals.jsx')) return 'audit-mocks';
      return null;
    },
    load(id) {
      if (id === 'virtual:frontend-audit') return `export { PersonaSettings } from ${JSON.stringify(path.join(root, 'frontend/pages/settings/persona-page.jsx'))}; export { MomentsMaterialsPage } from ${JSON.stringify(path.join(root, 'frontend/pages/moments/materials-page.jsx'))}; export { usePanel } from ${JSON.stringify(path.join(root, 'frontend/hooks/use-panel.mjs'))}; export { useWorkbench } from ${JSON.stringify(path.join(root, 'frontend/hooks/use-workbench.mjs'))}; export { beginComponent, flushEffects, reset, jsx, jsxs, Fragment } from 'fake-react'; export { flushPoll, resetPoll } from 'fake-poll';`;
      if (id === 'fake-react') return fakeReact;
      if (id === 'fake-poll') return fakePoll;
      if (id === 'fake-rpc') return fakeRpc;
      if (id === 'audit-mocks') return mocks;
      return null;
    },
  }],
});
try {
  const { output } = await build.generate({ format: 'esm' });
  const url = 'data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64');
  const module = await import(url);
  PersonaSettings = module.PersonaSettings;
  MomentsMaterialsPage = module.MomentsMaterialsPage;
  usePanel = module.usePanel;
  useWorkbench = module.useWorkbench;
  poll = { flush: module.flushPoll, reset: module.resetPoll };
  react = module;
} finally {
  await build.close();
}

function renderNode(node, id = 'root') {
  if (Array.isArray(node)) return node.map((item, index) => renderNode(item, id + '.' + index));
  if (node == null || typeof node === 'boolean' || typeof node !== 'object') return node;
  if (node.type === react.Fragment) return renderNode(node.props.children, id + '.fragment');
  if (typeof node.type === 'function') {
    const componentId = id + ':' + (node.type.name || 'anonymous') + (node.props.key ? ':' + node.props.key : '');
    const leave = react.beginComponent(componentId);
    let result;
    try { result = node.type(node.props); } finally { leave(); }
    return renderNode(result, componentId);
  }
  return { ...node, props: { ...node.props, children: renderNode(node.props.children, id + '.children') } };
}
const allNodes = node => Array.isArray(node) ? node.flatMap(allNodes) : !node || typeof node !== 'object' ? [] : [node, ...allNodes(node.props?.children)];
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' ? textOf(node.props?.children) : String(node ?? '');
const click = (tree, label) => {
  const node = allNodes(tree).find(item => item.type === 'button' && textOf(item.props.children).includes(label));
  assert(node, `expected button containing ${label}`); node.props.onClick?.();
};
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const settle = async () => { await Promise.resolve(); await Promise.resolve(); await new Promise(resolve => setImmediate(resolve)); };
function renderHook(hook, id, ...args) {
  const leave = react.beginComponent(id);
  try { return hook(...args); } finally { leave(); }
}

test('generic warning reread queries status instead of replaying a failed scoped cancel', async t => {
  t.after(() => { react.reset(); poll.reset(); });
  const calls = [], status = { online: true, account: { id: 'synthetic-owner' }, conversations: [], settings: {}, persona: {}, modelConfig: {}, storage: {}, remote: {} };
  const connection = { rpc: { call: async (_channel, endpoint, payload) => {
    calls.push({ endpoint, payload });
    if (endpoint === 'cancel') throw Error('synthetic result uncertain');
    if (endpoint === 'status') return status;
    return {};
  } } };
  renderHook(usePanel, 'retry-panel', connection); react.flushEffects(); await settle();
  let state = renderHook(usePanel, 'retry-panel', connection);
  const scope = { accountId: 'synthetic-owner', chatType: 'private', peerId: 'synthetic-chat-A' };
  await state.action('cancel', scope);
  state = renderHook(usePanel, 'retry-panel', connection);
  await state.retryWarning();
  assert.deepEqual(calls.filter(call => ['cancel', 'status'].includes(call.endpoint)), [
    { endpoint: 'status', payload: {} },
    { endpoint: 'cancel', payload: scope },
    { endpoint: 'status', payload: {} },
  ]);
  assert.deepEqual(calls.filter(call => call.endpoint === 'cancel').map(call => call.payload), [scope]);
});

test('a late manual workbench refresh cannot overwrite a newer polling snapshot', async t => {
  t.after(() => { react.reset(); poll.reset(); });
  const manual = deferred(), polled = deferred(); let calls = 0;
  const connection = async () => {
    calls++;
    if (calls === 1) return { revision: 0 };
    if (calls === 2) return manual.promise;
    if (calls === 3) return polled.promise;
    throw Error('Unexpected synthetic request');
  };
  renderHook(useWorkbench, 'workbench-race', connection, 'synthetic-owner', 'synthetic.read', '', 1000);
  react.flushEffects(); await settle();
  let state = renderHook(useWorkbench, 'workbench-race', connection, 'synthetic-owner', 'synthetic.read', '', 1000);
  assert.equal(state.data.revision, 0);
  const manualPending = state.refresh(); await settle();
  const pollPending = poll.flush(); await settle();
  polled.resolve({ revision: 2 }); await pollPending;
  state = renderHook(useWorkbench, 'workbench-race', connection, 'synthetic-owner', 'synthetic.read', '', 1000);
  assert.equal(state.data.revision, 2);
  manual.resolve({ revision: 1 }); await manualPending;
  state = renderHook(useWorkbench, 'workbench-race', connection, 'synthetic-owner', 'synthetic.read', '', 1000);
  assert.equal(state.data.revision, 2, 'an older manually-triggered response must not roll state back');
});

function fixture({ deferAccountB = false } = {}) {
  const calls = [], requests = [], distill = deferred(), candidatesB = deferred();
  const rpc = (endpoint, payload, signal) => {
    calls.push({ endpoint, payload, signal });
    if (endpoint === 'persona.candidates') {
      const rows = [{ senderId: payload.accountId === 'acct-A' ? 'person-A' : 'person-B', name: payload.accountId, count: 3, chats: ['synthetic-chat'] }];
      return payload.accountId === 'acct-B' && deferAccountB ? candidatesB.promise : Promise.resolve(rows);
    }
    if (endpoint === 'persona.distill') { requests.push({ ...payload, promise: distill.promise, signal }); return distill.promise; }
    return Promise.resolve({});
  };
  const props = accountId => ({
    rpc, accountId, draft: { name: '手写全局草稿', aliases: '', prompt: '手写正文', personaMode: 'standard' },
    personas: { activeId: 'active', items: [{ id: 'active', name: '已保存人设', source: 'manual', chars: 5 }] },
    blocked: false, busy: '', dirty: true, notice: null, onChange() {}, onSave() {}, onReset() {},
    onBack() {}, backLabel: '返回', onRestoreDefault() {}, onSelectPersona() {}, onDeletePersona() {},
    onCreatePersona: async value => { calls.push({ endpoint: 'persona.create', payload: value }); return { accountId }; },
  });
  const render = accountId => renderNode(react.jsx(PersonaSettings, props(accountId)));
  return { calls, requests, distill, candidatesB, render };
}

async function openDistill(f) {
  let tree = f.render('acct-A');
  click(tree, '人设库'); tree = f.render('acct-A');
  click(tree, '从聊天记录提炼'); tree = f.render('acct-A'); react.flushEffects();
  await settle(); tree = f.render('acct-A');
  const select = allNodes(tree).find(node => node.type === 'select' && node.props.id === 'wa-distill-person');
  assert(select, 'distill source select should render; rendered buttons=' + allNodes(tree).filter(node => node.type === 'button').map(node => textOf(node.props.children)).join('|'));
  select.props.onChange({ target: { value: 'person-A' } });
  tree = f.render('acct-A'); click(tree, '生成草稿');
  await settle();
  return f.render('acct-A');
}

test('late distillation from the previous account does not populate the current account draft', async t => {
  t.after(() => react.reset());
  const f = fixture();
  await openDistill(f);
  assert.equal(f.requests.length, 1);
  assert.deepEqual({ accountId: f.requests[0].accountId, senderId: f.requests[0].senderId }, { accountId: 'acct-A', senderId: 'person-A' });

  // Model a status/account switch while the already-validated A response is still
  // queued for renderer continuation. The component instance remains mounted.
  let tree = f.render('acct-B');
  let currentTree = tree;
  assert.equal(allNodes(currentTree).find(node => node.type === 'select' && node.props.id === 'wa-distill-person'), undefined,
    'old account choices must be hidden in the first B render');
  react.flushEffects(); await settle(); tree = f.render('acct-B');
  assert.equal(f.requests[0].signal.aborted, true, 'the old account distill operation must be cancelled');
  assert.equal(f.requests[0].signal.aborted, true, 'A distill request must be cancelled on account switch');
  f.distill.resolve({ senderId: 'person-A', warmth: 'balanced', suggestedName: 'A 的合成风格', persona: { prompt: 'A 的合成文本' } });
  await settle(); tree = f.render('acct-B');

  const generated = allNodes(tree).find(node => node.type === 'textarea' && node.props.id === 'wa-distill-body');
  assert.equal(generated, undefined, 'A result must be discarded instead of appearing in B distillation editor');
  click(tree, '当前人设'); tree = f.render('acct-B');
  const handwritten = allNodes(tree).find(node => node.type === 'textarea' && node.props.id === 'wa-persona-prompt');
  assert.equal(handwritten?.props.value, '手写正文');
  click(tree, '人设库'); tree = f.render('acct-B'); click(tree, '取消'); tree = f.render('acct-B');
  assert(allNodes(tree).some(node => node.type === 'span' && textOf(node.props.children).includes('已保存人设')));
});

test('account switch clears old source choices while new candidates are pending', async t => {
  t.after(() => react.reset());
  const f = fixture({ deferAccountB: true });
  let tree = f.render('acct-A'); click(tree, '人设库'); tree = f.render('acct-A');
  click(tree, '从聊天记录提炼'); tree = f.render('acct-A'); react.flushEffects(); await settle(); tree = f.render('acct-A');
  let select = allNodes(tree).find(node => node.type === 'select' && node.props.id === 'wa-distill-person');
  assert(select); select.props.onChange({ target: { value: 'person-A' } });
  tree = f.render('acct-A');

  tree = f.render('acct-B');
  select = allNodes(tree).find(node => node.type === 'select' && node.props.id === 'wa-distill-person');
  assert.equal(select, undefined, 'old choices must not appear in the first B render');
  react.flushEffects(); tree = f.render('acct-B');
  select = allNodes(tree).find(node => node.type === 'select' && node.props.id === 'wa-distill-person');
  assert.equal(select, undefined, 'old account candidates must not remain selectable while B list is loading');
  f.candidatesB.resolve([{ senderId: 'person-B', name: 'acct-B', count: 2, chats: ['synthetic-chat-B'] }]);
  await settle(); tree = f.render('acct-B');
  select = allNodes(tree).find(node => node.type === 'select' && node.props.id === 'wa-distill-person');
  assert(select); assert.deepEqual(allNodes(select).filter(node => node.type === 'option').map(node => node.props.value), ['', 'person-B']);
});

test('persona history previews and restores an immutable version only into the unsaved draft', async t => {
  t.after(() => react.reset());
  const original = '旧人设\n松弛、有点机灵。', current = '当前人设\n短句、少解释。';
  const versions = [
    { id: 'a'.repeat(24), savedAt: 1000, chars: original.length, current: false },
    { id: 'b'.repeat(24), savedAt: 2000, chars: current.length, current: true },
  ];
  const calls = [], changes = []; let saves = 0;
  const rpc = async (endpoint, payload) => {
    calls.push({ endpoint, payload });
    if (endpoint === 'persona.history') return { activeId: 'default', currentHash: 'b'.repeat(24), truncated: false, versions };
    if (endpoint === 'persona.history.get') return { id: payload.version, prompt: payload.version === 'a'.repeat(24) ? original : current };
    throw Error('Unexpected synthetic RPC: ' + endpoint);
  };
  const props = { rpc, accountId: 'synthetic-owner', draft: { name: '小胖', aliases: '', prompt: current, personaMode: 'standard' },
    personas: { activeId: 'default', items: [{ id: 'default', name: '小胖', source: 'manual', chars: current.length }] },
    blocked: false, busy: '', dirty: false, notice: null,
    onChange(value) { changes.push(value); }, onSave() { saves++; }, onReset() {}, onBack() {}, backLabel: '返回', onRestoreDefault() {},
    onSelectPersona() {}, onCreatePersona() {}, onDeletePersona() {} };
  const render = () => renderNode(react.jsx(PersonaSettings, props));
  let tree = render();
  const summary = allNodes(tree).find(node => node.type === 'summary' && textOf(node.props.children).includes('版本历史'));
  assert(summary, 'version history should be visible but collapsed by default');
  const details = allNodes(tree).find(node => node.type === 'details' && allNodes(node).includes(summary));
  assert(details?.props.onToggle);
  details.props.onToggle({ currentTarget: { open: true } });
  tree = render(); react.flushEffects(); await settle(); tree = render();
  assert(calls.some(call => call.endpoint === 'persona.history'));
  assert(allNodes(tree).some(node => node.type === 'option' && textOf(node.props.children).includes('当前保存版')));
  const selector = allNodes(tree).find(node => node.type === 'select' && node.props.id === 'wa-persona-history-version');
  assert(selector);
  assert.equal(selector.props.disabled, false, 'listing must finish loading even when selecting its current version starts preview');
  selector.props.onChange({ target: { value: 'a'.repeat(24) } });
  tree = render(); react.flushEffects(); await settle(); tree = render();
  assert(calls.some(call => call.endpoint === 'persona.history.get' && call.payload.version === 'a'.repeat(24)));
  assert(allNodes(tree).some(node => node.props?.['data-testid'] === 'persona-history-diff'));
  click(tree, '载入为编辑草稿');
  assert.equal(changes.length, 1);
  assert.equal(changes[0].prompt, original);
  assert.equal(saves, 0, 'preview restore must not save configuration');
});

test('material source citations render without an undefined helper', t => {
  t.after(() => { delete globalThis.__auditWorkbenchState; react.reset(); });
  globalThis.__auditWorkbenchState = {
    data: { accountId: 'synthetic-owner', items: [{ id: 'material-1', revision: 1, title: '合成素材', text: '合成正文', url: '', enabled: true,
      available: true, selectable: true, usedCurrentVersion: false, uses: [], image: false, sources: [{ name: '合成来源', chatType: 'private', peerId: 'synthetic-peer', at: 1 }],
      origin: 'chat', updatedAt: 1, expiresAt: null }], settings: { enabled: false, sources: [] }, running: false },
    busy: false, loading: false, error: '', refreshError: '', setNotice() {}, execute: async () => null, refresh: async () => null,
  };
  const tree = renderNode(react.jsx(MomentsMaterialsPage, { rpc: async () => ({}), status: { account: { id: 'synthetic-owner' }, online: false, timeSettings: {} } }));
  assert(allNodes(tree).some(node => node.type === 'summary' && textOf(node.props.children).includes('取材来源')));
});
