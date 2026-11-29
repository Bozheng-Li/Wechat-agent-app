import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { AppAgentRunner } from '../../modules/agent/runner.mjs';
import { readMethodTemplate, withMethodTemplate } from './template.mjs';
import { discoverEvaluationRoots } from './settings-paths.mjs';

/** Exercise both real runner modes and tool dispatch with a fake model, before any billable call. */
export async function runExperiment({ projectRoot, outDir }) {
  const template = readMethodTemplate(path.join(projectRoot, 'experiments/hana-methods/template.md'));
  const checks = [];
  const first = path.join(outDir, 'first'), second = path.join(outDir, 'second'), third = path.join(outDir, 'third');
  const chain = new Map([[first, { root: second }], [second, { root: third }]]);
  const discover = (explicitHome, pointers = chain) => discoverEvaluationRoots({ explicitHome, defaultHome: first, readPointer: directory => pointers.get(directory) });
  assert.deepEqual(discover(undefined), { credentialRoot: second, dataRoot: third });
  assert.deepEqual(discover(first), { credentialRoot: first, dataRoot: third });
  assert.deepEqual(discover(first, new Map()), { credentialRoot: first, dataRoot: first });
  assert.deepEqual(discover(first, new Map([[first, { root: first }]])), { credentialRoot: first, dataRoot: first });
  assert.throws(() => discover(undefined, new Map([[first, { root: second }], [second, { root: first }]])), /循环/u);
  assert.throws(() => discover(first, new Map([[first, { root: second, pending: { mode: 'use' } }]])), /迁移/u);
  checks.push({ feature: 'data-root-discovery', cases: 6, passed: true });
  for (const promptStrategy of ['legacy', 'progressive-v1']) for (const personaMode of ['standard', 'high-precision']) {
    const results = {};
    for (const variant of ['A', 'B']) {
      const selection = { provider: 'fake', model: 'fake-model' };
      const llm = { listProviders: () => [{ id: 'fake' }], listModels: async () => [{ id: 'fake-model' }] };
      const settings = { persona: { name: '评测助手', aliases: [], personaMode, prompt: '自然回答；准确使用提供的事实。' },
        modelConfig: { promptStrategy, webSearch: false, maxTokens: 1024 } };
      const captured = [], tools = [];
      const runner = new AppAgentRunner({ llm }, () => selection, () => settings);
      runner.client = { complete: async options => {
        const before = JSON.stringify(options.messages);
        const actual = variant === 'B' ? withMethodTemplate(options, template.text) : options;
        assert.equal(JSON.stringify(options.messages), before, 'treatment must not mutate original request');
        captured.push({ messages: structuredClone(actual.messages), tools: actual.tools.map(tool => tool.name),
          maxTokens: actual.maxTokens, temperature: actual.temperature, selection: actual.selection });
        const isExpression = actual.messages[0].content.startsWith('这是微信回复的人设表达阶段');
        const hasResult = actual.messages.some(message => message.role === 'tool');
        if (!isExpression && !hasResult) return { message: { role: 'assistant', content: null, tool_calls: [
          { id: 'synthetic-1', type: 'function', function: { name: 'lookup_eval', arguments: '{"query":"人数"}' } } ] }, finishReason: 'tool_calls' };
        return { message: { role: 'assistant', content: personaMode === 'high-precision' && !isExpression
          ? JSON.stringify({ request: '人数', facts: ['人数为12人'], constraints: [], unknown: [] }) : '人数为12人。' }, finishReason: 'stop' };
      } };
      const result = await runner.run({ text: '请查人数，只告诉我结果。', group: false, now: () => Date.parse('2026-11-21T12:00:00+08:00'),
        speaker: { id: 'eval-user', name: '测试用户' }, account: { id: 'eval-bot', nickname: '评测助手' },
        tools: [{ name: 'lookup_eval', description: '读取合成记录', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
          execute: async args => { tools.push(args); return JSON.stringify({ people: 12 }); } }] });
      results[variant] = { captured, tools, result };
    }
    assert.equal(results.A.result.text, results.B.result.text);
    assert.deepEqual(results.A.tools, [{ query: '人数' }]);
    assert.deepEqual(results.A.tools, results.B.tools);
    assert.equal(results.A.captured.length, personaMode === 'high-precision' ? 3 : 2);
    assert.equal(results.A.captured.length, results.B.captured.length);
    const restored = results.B.captured.map(request => ({ ...request, messages: request.messages.map(message => message.role !== 'system' ? message :
      { ...message, content: message.content.replace('\n\n【本次试验的方法参考】\n' + template.text + '\n【本次试验的方法参考结束】', '') }) }));
    assert.deepEqual(results.A.captured, restored, 'A/B controls must match after removing the template');
    checks.push({ promptStrategy, personaMode, callsPerVariant: results.A.captured.length, toolsPerVariant: 1, passed: true });
  }
  fs.writeFileSync(path.join(outDir, 'verification.json'), JSON.stringify({ actualModelCalls: 0, actualWechatMessages: 0,
    checks, passed: checks.every(check => check.passed), templateHash: template.sha256 }, null, 2) + '\n');
  console.log(JSON.stringify({ event: 'verified', checks, actualModelCalls: 0 }));
  return true;
}
