// Shared alert domain types — used by the web app (server schemas, client API
// wrapper, UI) and the worker scheduler. Mirrors the approved prototype data
// shapes (tmp/alerts .../data.js) and the alert / alert_recipient / alert_user /
// alert_template Prisma models.
//
// type:     1=message 2=notification 3=warning 4=error
// priority: 1=low 2=medium 3=high

export const ALERT_TYPES = [1, 2, 3, 4] as const;
export type AlertType = (typeof ALERT_TYPES)[number];
export const ALERT_TYPE_KEYS: Record<AlertType, 'message' | 'notification' | 'warning' | 'error'> = {
  1: 'message',
  2: 'notification',
  3: 'warning',
  4: 'error',
};

export const ALERT_PRIORITIES = [1, 2, 3] as const;
export type AlertPriority = (typeof ALERT_PRIORITIES)[number];
export const ALERT_PRIORITY_KEYS: Record<AlertPriority, 'low' | 'medium' | 'high'> = {
  1: 'low',
  2: 'medium',
  3: 'high',
};

export const ALERT_RECIPIENT_TYPES = ['user', 'role', 'office', 'all'] as const;
export type AlertRecipientType = (typeof ALERT_RECIPIENT_TYPES)[number];

/** Recipient as supplied by the create/edit form. `id` omitted when type='all'. */
export interface AlertRecipientInput {
  type: AlertRecipientType;
  id?: string;
}

/** Recipient as stored/returned (alert_recipient row shape). */
export interface AlertRecipientRow {
  recipientType: AlertRecipientType;
  recipientId: string | null;
}

/** Fan-out / read-receipt row (alert_user), enriched with the user's names. */
export interface AlertUserRow {
  userId: string;
  readAt: string | null;
  user?: { firstName: string | null; lastName: string | null; email: string };
}

export interface AlertCreatedBy {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
}

/** The alert DTO returned by the API (createdBy + alertUsers carry names, never raw UUIDs). */
export interface AlertRow {
  id: string;
  createdAt: string;
  userId: string;
  title: string;
  content: string;
  type: number;
  priority: number;
  scheduledAt: string | null;
  sent: boolean;
  softDelete: boolean | null;
  createdBy: AlertCreatedBy | null;
  recipients: AlertRecipientRow[];
  alertUsers: AlertUserRow[];
}

export interface AlertTemplateRow {
  id: string;
  name: string;
  title: string;
  content: string;
  type: number;
  priority: number;
}

/** Derived status used by list/detail badges. */
export type AlertStatus = 'draft' | 'scheduled' | 'sent';
export function alertStatus(a: Pick<AlertRow, 'sent' | 'scheduledAt'>): AlertStatus {
  if (a.sent) return 'sent';
  if (a.scheduledAt) return 'scheduled';
  return 'draft';
}
