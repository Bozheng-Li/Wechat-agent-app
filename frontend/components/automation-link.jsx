import { Button } from './button.jsx';
import { Glyph } from './glyph.jsx';
import { conversationKey } from '../shared/conversations.mjs';

export function AutomationLink({ onNavigate, from, section, peer, children = '自动功能设置' }) {
  return <Button quiet icon="link" className="wa-chain-link" onClick={() => onNavigate('automation', from, {
    section, ...(peer ? { peerKey: conversationKey(peer) } : {}),
  })}><span>{children}</span><Glyph name="arrow" className="wa-chain-arrow" /></Button>;
}
