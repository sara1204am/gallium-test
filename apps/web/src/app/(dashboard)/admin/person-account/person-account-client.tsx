'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

interface PortalAccount {
  id: string;
  email: string;
  phone: string | null;
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
  beneficiary: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    officeId: string | null;
  } | null;
}

interface CreateForm {
  beneficiaryId: string;
  email: string;
  phone: string;
}

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const p of document.cookie.split(';')) {
    const [k, ...v] = p.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(v.join('='));
  }
  return '';
}

export function PersonAccountClient() {
  const t = useTranslations('adminPages');
  const [items, setItems] = useState<PortalAccount[] | null>(null);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'suspended'>('');
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>({ beneficiaryId: '', email: '', phone: '' });
  const [createError, setCreateError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (statusFilter) params.set('status', statusFilter);
    const res = await fetch(`/api/admin/person-account?${params.toString()}`);
    if (!res.ok) {
      setError(t('personAccount.errors.loadFailed'));
      return;
    }
    const body = await res.json();
    setItems(body.items ?? []);
  }, [q, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setStatus(id: string, status: 'active' | 'suspended') {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/person-account/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        setError(t('personAccount.errors.statusFailed'));
        return;
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    const res = await fetch('/api/admin/person-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
      body: JSON.stringify({
        beneficiaryId: form.beneficiaryId,
        email: form.email,
        phone: form.phone || undefined,
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setCreateError(body?.error?.code ?? 'unknown');
      return;
    }
    setShowCreate(false);
    setForm({ beneficiaryId: '', email: '', phone: '' });
    await load();
  }

  return (
    <div>
      <div style={styles.toolbar}>
        <input
          type="search"
          placeholder={t('personAccount.searchPlaceholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={styles.input}
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as '' | 'active' | 'suspended')}
          style={styles.input}
        >
          <option value="">{t('personAccount.statusAll')}</option>
          <option value="active">{t('personAccount.statusActive')}</option>
          <option value="suspended">{t('personAccount.statusSuspended')}</option>
        </select>
        <button type="button" onClick={() => setShowCreate((v) => !v)} style={styles.primary}>
          {showCreate ? t('personAccount.cancel') : t('personAccount.newAccount')}
        </button>
      </div>

      {showCreate && (
        <form onSubmit={createAccount} style={styles.createForm}>
          <input
            placeholder={t('personAccount.form.beneficiaryId')}
            value={form.beneficiaryId}
            onChange={(e) => setForm({ ...form, beneficiaryId: e.target.value })}
            required
            style={styles.input}
          />
          <input
            type="email"
            placeholder={t('personAccount.form.email')}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
            style={styles.input}
          />
          <input
            type="tel"
            placeholder={t('personAccount.form.phone')}
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            style={styles.input}
          />
          <button type="submit" style={styles.primary}>{t('personAccount.form.create')}</button>
          {createError && <span style={styles.error}>{createError}</span>}
        </form>
      )}

      {error && <p style={styles.error}>{error}</p>}
      {items === null && <p style={styles.muted}>{t('personAccount.loading')}</p>}
      {items !== null && items.length === 0 && (
        <p style={styles.muted}>{t('personAccount.empty')}</p>
      )}
      {items !== null && items.length > 0 && (
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>{t('personAccount.columns.beneficiary')}</th>
              <th style={styles.th}>{t('personAccount.columns.email')}</th>
              <th style={styles.th}>{t('personAccount.columns.phone')}</th>
              <th style={styles.th}>{t('personAccount.columns.status')}</th>
              <th style={styles.th}>{t('personAccount.columns.lastAccess')}</th>
              <th style={styles.th}>{t('personAccount.columns.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td style={styles.td}>
                  {it.beneficiary
                    ? `${it.beneficiary.firstName ?? ''} ${it.beneficiary.lastName ?? ''}`.trim() || it.beneficiary.id
                    : '—'}
                </td>
                <td style={styles.td}>{it.email}</td>
                <td style={styles.td}>{it.phone ?? '—'}</td>
                <td style={styles.td}>
                  <span style={it.status === 'active' ? styles.badgeOk : styles.badgeWarn}>
                    {it.status}
                  </span>
                </td>
                <td style={styles.td}>{it.lastLoginAt ? it.lastLoginAt.slice(0, 16).replace('T', ' ') : '—'}</td>
                <td style={styles.td}>
                  {it.status === 'active' ? (
                    <button
                      type="button"
                      disabled={busyId === it.id}
                      onClick={() => setStatus(it.id, 'suspended')}
                      style={styles.linkBtn}
                    >
                      {t('personAccount.actions.suspend')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === it.id}
                      onClick={() => setStatus(it.id, 'active')}
                      style={styles.linkBtn}
                    >
                      {t('personAccount.actions.activate')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  toolbar: { display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center' },
  input: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '6px 10px',
    fontSize: 14,
  },
  primary: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '6px 12px',
    fontSize: 14,
    fontWeight: 500,
  },
  createForm: {
    display: 'flex',
    gap: 8,
    alignItems: 'center',
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 12,
    marginBottom: 12,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 14,
  },
  th: {
    textAlign: 'left',
    padding: '8px 8px',
    borderBottom: '1px solid var(--color-border)',
    fontWeight: 600,
    fontSize: 12,
    color: 'var(--color-muted)',
    textTransform: 'uppercase',
  },
  td: {
    padding: '10px 8px',
    borderBottom: '1px solid var(--color-border)',
  },
  badgeOk: {
    background: '#ecfdf5',
    color: '#065f46',
    padding: '2px 8px',
    borderRadius: 99,
    fontSize: 12,
  },
  badgeWarn: {
    background: '#fef3c7',
    color: '#92400e',
    padding: '2px 8px',
    borderRadius: 99,
    fontSize: 12,
  },
  linkBtn: {
    background: 'transparent',
    border: 'none',
    color: 'var(--color-primary)',
    fontSize: 14,
    cursor: 'pointer',
  },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  error: { color: 'var(--color-danger)', fontSize: 14 },
};
