// Build AlertForm `initialData` from query-param prefill (the AI assistant's
// "create alert" deep-link, e.g.
//   /admin/alerts/new?title=…&content=…&type=1&priority=2&scheduledAt=…&recipients=role:north
// Recipients are repeatable: `?recipients=role:north&recipients=user:abc`.

import type { AlertRecipientInput } from '@/lib/api/alert';
import type { AlertFormInitialData } from './AlertForm';

const RECIPIENT_TYPES = ['user', 'role', 'office', 'all'] as const;
type RecipientType = (typeof RECIPIENT_TYPES)[number];

function isRecipientType(s: string): s is RecipientType {
  return (RECIPIENT_TYPES as readonly string[]).includes(s);
}

function parseRecipients(values: string[]): AlertRecipientInput[] {
  const out: AlertRecipientInput[] = [];
  for (const raw of values) {
    const v = raw.trim();
    if (!v) continue;
    if (v === 'all') {
      out.push({ type: 'all' });
      continue;
    }
    const idx = v.indexOf(':');
    const type = idx === -1 ? v : v.slice(0, idx);
    const id = idx === -1 ? '' : v.slice(idx + 1);
    if (isRecipientType(type) && type !== 'all' && id) out.push({ type, id });
  }
  return out;
}

export interface SearchParamsLike {
  get(key: string): string | null;
  getAll(key: string): string[];
}

export function alertInitialFromParams(sp: SearchParamsLike): AlertFormInitialData {
  return {
    title: sp.get('title') ?? '',
    content: sp.get('content') ?? '',
    type: Number(sp.get('type')) || 1,
    priority: Number(sp.get('priority')) || 1,
    scheduledAt: sp.get('scheduledAt') || null,
    recipients: parseRecipients(sp.getAll('recipients')),
  };
}
