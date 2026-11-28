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

const stubComponents = `
import { jsx } from 'fake-react';
export function PageHead({ children }) { return jsx('header', { children }); }
export function WorkspaceTabs({ children }) { return jsx('div', { children }); }
export function WorkspacePanels({ children }) { return jsx('div', { children }); }
export function Button({ children, ...props }) { return jsx('button', { ...props, children }); }
export function Glyph({ name }) { return jsx('span', { 'data-glyph': name }); }
export function Empty({ children }) { return jsx('div', { children }); }
export function Tag({ children }) { return jsx('span', { children }); }
export function CleanupControl() { return null; }
export function AutomationLink() { return null; }
export function ScheduleCountdown() { return null; }
export function useVisualMotion() { return { enabled: true }; }
export function useInteractions() {
  return { data: { runs: [], automation: null, current: null }, busy: '', error: '', refreshError: '', execute: async () => null, refresh: async () => null };
}
export function ExecutionGraph({ trace, onTask, onResult }) { return jsx('div', { 'data-testid': 'stub-graph', 'data-trace-id': trace.id, onClick: onTask, onContextMenu: onResult }); }
`;

const build = await rolldown({
  input: 'virtual:chain-ui-test',
  platform: 'node',
  plugins: [{
    name: 'chain-ui-test-stubs',
    resolveId(id, importer) {
      const norm = id.replaceAll('\\', '/'), imp = (importer || '').replaceAll('\\', '/');
      if (id === 'virtual:chain-ui-test') return id;
      if (id === 'react' || id === 'react/jsx-runtime') return 'fake-react';
      if (id === 'fake-react' || id === 'stub-ui') return id;
      if (norm.includes('/components/page-ui.jsx') || norm.includes('/components/workspace-tabs.jsx') ||
          norm.includes('/components/button.jsx') || norm.includes('/components/glyph.jsx') ||
          norm.includes('/components/workbench-ui.jsx') || norm.includes('/components/cleanup-control.jsx') ||
          norm.includes('/components/automation-link.jsx') || norm.includes('/components/schedule-countdown.jsx') ||
          norm.includes('/components/visuals.jsx') || norm.includes('/pages/moments/use-interactions.mjs') ||
          (norm === './graph.jsx' && imp.endsWith('/pages/traces/detail.jsx'))) return 'stub-ui';
      return null;
    },
    load(id) {
      if (id === 'virtual:chain-ui-test') return `
        export { usePanel } from ${JSON.stringify(path.join(root, 'frontend/hooks/use-panel.mjs'))};
        export { ExecutionTracesPage } from ${JSON.stringify(path.join(root, 'frontend/pages/traces/page.jsx'))};
        export { TraceInspector } from ${JSON.stringify(path.join(root, 'frontend/pages/traces/inspector.jsx'))};
        export { MomentsInteractionsPage } from ${JSON.stringify(path.join(root, 'frontend/pages/moments/interactions-page.jsx'))};
        export { beginComponent, flushEffects, reset, jsx, jsxs, Fragment } from 'fake-react';
      `;
      if (id === 'fake-react') return fakeReact;
      if (id === 'stub-ui') return stubComponents;
      return null;
    },
  }],
});

let mod;
try {
  const { output } = await build.generate({ format: 'esm' });
  mod = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
} finally {
  await build.close();
}

const renderNode = (node, id = 'root') => {
  if (Array.isArray(node)) return node.map((item, index) => renderNode(item, id + '.' + index));
  if (node == null || typeof node === 'boolean' || typeof node !== 'object') return node;
  if (node.type === mod.Fragment) return renderNode(node.props.children, id + '.fragment');
  if (typeof node.type === 'function') {
    const componentId = id + ':' + (node.type.name || 'anon') + (node.props.key ? ':' + node.props.key : '');
    const leave = mod.beginComponent(componentId);
    let out;
    try { out = node.type(node.props); } finally { leave(); }
    return renderNode(out, componentId);
  }
  return { ...node, props: { ...node.props, children: renderNode(node.props.children, id + '.children') } };
};
const allNodes = node => Array.isArray(node) ? node.flatMap(allNodes) : !node || typeof node !== 'object' ? [] : [node, ...allNodes(node.props?.children)];
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' ? textOf(node.props?.children) : String(node ?? '');
const settle = async () => { await Promise.resolve(); await Promise.resolve(); await new Promise(resolve => setImmediate(resolve)); };

test('usePanel builds and navigates chained breadcrumb history cleanly', async t => {
  t.after(() => mod.reset());
  const conn = { rpc: { call: async () => ({ ok: true, value: { account: { id: 'a1' }, settings: {}, conversations: [] } }) } };
  const run = () => {
    const leave = mod.beginComponent('panel-hook');
    try { return mod.usePanel(conn); } finally { leave(); }
  };
  let state = run();
  assert.deepEqual(state.navChain, []);
  state.navigate('automation', 'moments', { section: 'moments-publishing' });
  state = run();
  assert.equal(state.page, 'automation');
  assert.deepEqual(state.navChain, ['moments']);
  state.navigate('time', 'automation');
  state = run();
  assert.equal(state.page, 'time');
  assert.deepEqual(state.navChain, ['moments', 'automation']);
  state.jumpToChain('moments');
  state = run();
  assert.equal(state.page, 'moments');
  assert.deepEqual(state.navChain, []);
  state.navigate('automation', 'moments', { section: 'moments-likes' });
  state = run();
  assert.deepEqual(state.navChain, ['moments']);
  state.navigate('traces');
  state = run();
  assert.equal(state.page, 'traces');
  assert.deepEqual(state.navChain, []);
});

test('ExecutionTracesPage tracks parent-child task chain navigation and inspector jumps', async t => {
  t.after(() => mod.reset());
  const traces = {
    't-root': { id: 't-root', type: 'conversation', title: '群聊回复任务', state: 'completed', createdAt: 1000, startedAt: 1000, finishedAt: 1200, modelCalls: 1, toolCalls: 0 },
    't-child': { id: 't-child', type: 'memory', title: '整理人物记忆', state: 'completed', createdAt: 1100, startedAt: 1100, finishedAt: 1300, modelCalls: 1, toolCalls: 0, parentTraceId: 't-root' },
  };
  const stepsByTrace = {
    't-root': [
      { id: 's-1', seq: 1, kind: 'model', title: '生成回复', state: 'completed', startedAt: 1010, finishedAt: 1100 },
      { id: 's-2', seq: 2, kind: 'child', title: '安排关联任务', state: 'completed', startedAt: 1100, finishedAt: 1105, metadata: { traceId: 't-child', title: '整理人物记忆', type: 'memory' } },
    ],
    't-child': [
      { id: 's-c1', seq: 1, kind: 'model', title: '提炼记忆事实', state: 'completed', startedAt: 1110, finishedAt: 1290 },
    ],
  };
  const rpc = async (endpoint, payload) => {
    if (endpoint === 'traces.list') return { total: 2, items: [traces['t-child'], traces['t-root']], counts: { all: 2 }, summary: { active: 0, problems: 0, skipped: 0 }, hidden: { skipped: 0 } };
    if (endpoint === 'traces.get') return { trace: traces[payload.traceId], steps: stepsByTrace[payload.traceId], total: stepsByTrace[payload.traceId].length, limit: 100 };
    throw Error('unexpected ' + endpoint);
  };
  const render = () => {
    const tree = renderNode(mod.jsx(mod.ExecutionTracesPage, { rpc, status: { account: { id: 'acct-1' } } }), 'traces-page');
    mod.flushEffects();
    return tree;
  };
  let tree = render();
  await settle();
  tree = render();

  const groupRow = allNodes(tree).find(n => n.type === 'button' && n.props['data-group'] === 'background');
  assert(groupRow, 'background group row should render for memory trace on all tab');
  groupRow.props.onClick();
  tree = render();

  const childRow = allNodes(tree).find(n => n.type === 'button' && n.props['data-trace-id'] === 't-child');
  assert(childRow, 'child row should render');
  assert(allNodes(childRow).some(n => n.props?.className === 'wa-trace-chain-tag'), 'child row with parentTraceId shows chain tag');

  childRow.props.onClick();
  tree = render();
  await settle();
  tree = render();

  const chainBar = allNodes(tree).find(n => n.type === 'nav' && n.props.className === 'wa-trace-chain-bar');
  assert(chainBar, 'trace detail should render chain navigation bar when parentTraceId exists');
  const upstreamBtn = allNodes(chainBar).find(n => n.type === 'button' && n.props.className?.includes('is-parent'));
  assert(upstreamBtn, 'upstream parent button should exist in chain bar');
  upstreamBtn.props.onClick();
  tree = render();
  await settle();
  tree = render();

  const updatedChain = allNodes(tree).find(n => n.type === 'nav' && n.props.className === 'wa-trace-chain-bar');
  const chainButtons = allNodes(updatedChain).filter(n => n.type === 'button');
  assert.equal(chainButtons.length, 2, 'chain bar preserves both root and child trace after jumping upstream');
  assert(textOf(chainButtons[0]).includes('群聊回复任务'));
  assert(textOf(chainButtons[1]).includes('整理人物记忆'));
  const childRowInChain = allNodes(tree).find(n => n.type === 'button' && n.props['data-trace-id'] === 't-child');
  assert.equal(childRowInChain.props['data-in-chain'], 'true', 'left list highlights other nodes in active chain');

  // Verify inspector parent step jump & child trace jump card
  const jumps = [];
  const insp = renderNode(mod.jsx(mod.TraceInspector, {
    rpc, accountId: 'acct-1', traceId: 't-root',
    step: { ...stepsByTrace['t-root'][1], parentId: 's-1' },
    steps: stepsByTrace['t-root'],
    onSelect: (id, meta) => jumps.push({ kind: 'trace', id, meta }),
    onJumpStep: id => jumps.push({ kind: 'step', id }),
    onClose() {},
  }), 'inspector-test');
  const parentStepBtn = allNodes(insp).find(n => n.type === 'button' && n.props.className?.includes('wa-trace-parent-jump'));
  const childCardBtn = allNodes(insp).find(n => n.type === 'button' && n.props.className === 'wa-trace-chain-jump');
  assert(parentStepBtn && childCardBtn);
  parentStepBtn.props.onClick();
  childCardBtn.props.onClick();
  assert.deepEqual(jumps[0], { kind: 'step', id: 's-1' });
  assert.equal(jumps[1].kind, 'trace');
  assert.equal(jumps[1].id, 't-child');
});

test('MomentsInteractionsPage renders 3-stage chained workflow stepper', t => {
  t.after(() => mod.reset());
  const tree = renderNode(mod.jsx(mod.MomentsInteractionsPage, {
    rpc: async () => ({}),
    status: { account: { id: 'acct-1' }, online: true, timeSettings: {} },
  }), 'interactions-test');
  const stepper = allNodes(tree).find(n => n.type === 'ol' && n.props.className === 'wa-chain-stepper');
  assert(stepper, 'chained stepper should render');
  const steps = allNodes(stepper).filter(n => n.type === 'li');
  assert.equal(steps.length, 3);
  assert.equal(steps[0].props['data-state'], 'active');
});
