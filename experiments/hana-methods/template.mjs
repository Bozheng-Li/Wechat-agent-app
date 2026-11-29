import fs from 'node:fs';
import { createHash } from 'node:crypto';

export const TEMPLATE_ID = 'hana-methods-v1';
export function readMethodTemplate(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/u, '').trim();
  if (!text || text.length > 12000 || text.includes('\0')) throw new Error('候选模板为空或超出试验限制');
  return { id: TEMPLATE_ID, text, sha256: createHash('sha256').update(text).digest('hex'), chars: text.length };
}

/** Change only the system text passed to the existing client; keep every other control intact. */
export function withMethodTemplate(options, text) {
  if (!text) return options;
  const messages = options.messages.map(message => ({ ...message }));
  const system = messages.find(message => message.role === 'system');
  if (!system || typeof system.content !== 'string') throw new Error('本次请求没有可附加方法参考的系统提示');
  system.content += '\n\n【本次试验的方法参考】\n' + text + '\n【本次试验的方法参考结束】';
  return { ...options, messages };
}
