// Maps an AlertRow (API shape: recipients as {recipientType, recipientId}) to
// the AlertForm's initial-data shape (recipients as {type, id}).

import type { AlertRecipientInput, AlertRow } from '@/lib/api/alert';
import type { AlertFormInitialData } from './AlertForm';

export function toFormInitialData(a: AlertRow): AlertFormInitialData {
  return {
    id: a.id,
    title: a.title,
    content: a.content,
    type: a.type,
    priority: a.priority,
    scheduledAt: a.scheduledAt,
    sent: a.sent,
    recipients: a.recipients.map<AlertRecipientInput>((r) => {
      if (r.recipientType === 'all' || !r.recipientId) return { type: 'all' };
      if (r.recipientType === 'user') return { type: 'user', id: r.recipientId };
      if (r.recipientType === 'role') return { type: 'role', id: r.recipientId };
      return { type: 'office', id: r.recipientId };
    }),
  };
}
