'use client';

// Shared formatting helpers + small UI primitives for the alerts module,
// ported from the prototype's components.jsx. These reproduce the bespoke
// `.g-*` Tag / Pill / Checkbox / Avatar / Select markup 1:1.

import type { CSSProperties, ReactNode } from 'react';
import { ALERT_PRIORITY_KEYS, ALERT_TYPE_KEYS } from '@ga10/shared';
import type { AlertRecipientRow } from '@ga10/shared';
import { Icon } from './Icon';

// ─── Formatting helpers ───────────────────────────────────────────────────────

export interface NamedUser {
  id?: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}

export function initials(u?: NamedUser | null): string {
  if (!u) return '?';
  const a = (u.firstName || '')[0] || '';
  const b = (u.lastName || '')[0] || '';
  return (a + b).toUpperCase() || ((u.email || '?')[0] ?? '?').toUpperCase();
}

export function fullName(u?: NamedUser | null): string {
  if (!u) return '';
  return [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email || '';
}

export function fmtDate(s?: string | null): string {
  if (!s) return '—';
  return new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDateTime(s?: string | null): string {
  if (!s) return '—';
  return new Date(s).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function relTime(s?: string | null): string {
  if (!s) return '';
  const diff = Date.now() - new Date(s).getTime();
  const m = Math.round(diff / 60000);
  const h = Math.round(diff / 3600000);
  const d = Math.round(diff / 86400000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (h < 24) return `${h}h ago`;
  if (d < 30) return `${d}d ago`;
  return fmtDate(s);
}

/** Convert an ISO string to a value usable by <input type="datetime-local">. */
export function toLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ─── Recipient helpers ────────────────────────────────────────────────────────

export interface RecipientSummary {
  all: boolean;
  parts: { type: string; count: number }[];
}

export function recipientSummary(recipients: AlertRecipientRow[] | undefined): RecipientSummary {
  if (!recipients?.length) return { all: false, parts: [] };
  if (recipients.some((r) => r.recipientType === 'all')) {
    return { all: true, parts: [{ type: 'all', count: 0 }] };
  }
  const counts: Record<string, number> = {};
  for (const r of recipients) {
    counts[r.recipientType] = (counts[r.recipientType] || 0) + 1;
  }
  return { all: false, parts: Object.entries(counts).map(([type, count]) => ({ type, count })) };
}

// ─── Tags / Pills ─────────────────────────────────────────────────────────────

const TYPE_LABELS: Record<number, string> = { 1: 'Message', 2: 'Notification', 3: 'Warning', 4: 'Error' };
const PRIORITY_LABELS: Record<number, string> = { 1: 'Low', 2: 'Medium', 3: 'High' };

export function TypeTag({
  type,
  label,
  dot = true,
}: {
  type: number;
  label?: string;
  dot?: boolean;
}) {
  const key = ALERT_TYPE_KEYS[type as 1 | 2 | 3 | 4] ?? 'message';
  return (
    <span className={`g-tag g-tag-${key}`}>
      {dot && <i className="g-tag-dot" />}
      {label ?? TYPE_LABELS[type] ?? key}
    </span>
  );
}

export function StatusTag({ sent, label }: { sent: boolean; label?: string }) {
  return <span className={`g-tag ${sent ? 'g-tag-sent' : 'g-tag-draft'}`}>{label ?? (sent ? 'Sent' : 'Draft')}</span>;
}

export function PriorityPill({ priority, label }: { priority: number; label?: string }) {
  const key = ALERT_PRIORITY_KEYS[priority as 1 | 2 | 3] ?? 'low';
  return (
    <span className={`g-prio g-prio-${key}`}>
      <span className="g-prio-bar">
        <i />
        <i />
        <i />
      </span>
      {label ?? PRIORITY_LABELS[priority] ?? key}
    </span>
  );
}

// ─── Checkbox ─────────────────────────────────────────────────────────────────

export function Checkbox({
  checked,
  indeterminate,
  onChange,
  ariaLabel,
}: {
  checked?: boolean;
  indeterminate?: boolean;
  onChange?: (next: boolean) => void;
  ariaLabel?: string;
}) {
  const cls = `g-check${checked ? ' checked' : ''}${indeterminate ? ' indeterminate' : ''}`;
  return (
    // biome-ignore lint/a11y/useSemanticElements: bespoke styled tri-state checkbox (supports indeterminate); keyboard activation handled below, matching the prototype's .g-check markup
    <div
      className={cls}
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : !!checked}
      aria-label={ariaLabel}
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onChange?.(!checked);
      }}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          onChange?.(!checked);
        }
      }}
    >
      {indeterminate ? (
        <Icon name="menu" size={12} stroke={3} />
      ) : checked ? (
        <Icon name="check" size={12} stroke={3} />
      ) : null}
    </div>
  );
}

// ─── Avatar ───────────────────────────────────────────────────────────────────

const AVATAR_PALETTE = ['#1f2937', '#3730a3', '#9d174d', '#065f46', '#92400e', '#5b21b6', '#155e75'];

export function Avatar({ user, size = 34 }: { user?: NamedUser | null; size?: number }) {
  const idValue = user?.id ?? user?.email ?? '?';
  const idx = idValue.charCodeAt(idValue.length - 1) % AVATAR_PALETTE.length;
  return (
    <div
      className="g-avatar"
      style={{ width: size, height: size, fontSize: size * 0.38, background: AVATAR_PALETTE[idx] }}
    >
      {initials(user)}
    </div>
  );
}

// ─── Select (native, styled) ──────────────────────────────────────────────────

export function Select({
  value,
  onChange,
  children,
  className = '',
  style,
  ariaLabel,
}: {
  value: string | number;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}) {
  return (
    <div className="g-select-wrap" style={style}>
      <select
        className={`g-select ${className}`.trim()}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
      >
        {children}
      </select>
      <span className="chev">
        <Icon name="chevronDown" size={15} />
      </span>
    </div>
  );
}
