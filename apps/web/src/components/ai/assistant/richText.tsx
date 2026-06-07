/**
 * Tiny rich-text renderer + time formatter for assistant messages.
 * Faithful port of the prototype's `renderRich` / `fmtTime` (assistant-parts.jsx):
 *   **bold** → <strong>, `code` → <code>, blank lines → paragraphs.
 * Input is trusted assistant/engine content (no raw HTML is interpreted).
 */

import type { ReactNode } from 'react';

export function fmtTime(ts: number | undefined): string {
  const d = ts ? new Date(ts) : new Date();
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function renderRich(text: string): ReactNode {
  const paras = String(text).split(/\n\n+/);
  return paras.map((para, pi) => {
    const parts: ReactNode[] = [];
    const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    let last = 0;
    let m: RegExpExecArray | null = re.exec(para);
    while (m !== null) {
      if (m.index > last) parts.push(para.slice(last, m.index));
      const tok = m[0];
      if (tok.startsWith('**')) parts.push(<strong key={m.index}>{tok.slice(2, -2)}</strong>);
      else parts.push(<code key={m.index}>{tok.slice(1, -1)}</code>);
      last = m.index + tok.length;
      m = re.exec(para);
    }
    if (last < para.length) parts.push(para.slice(last));
    // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs are static, never reordered.
    return <p key={pi}>{parts}</p>;
  });
}
