'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

interface AnonLog {
  id: string;
  entityType: string;
  entityId: string;
  requestedBy: string;
  fieldsRedacted: string[];
  status: string;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
}

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const p of document.cookie.split(';')) {
    const [k, ...v] = p.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(v.join('='));
  }
  return '';
}

const STATUS_COLOR: Record<string, string> = {
  PENDING: '#92400e',
  DONE: '#065f46',
  FAILED: '#991b1b',
};

export function AnonymizerClient() {
  const t = useTranslations('adminPages');
  const [logs, setLogs] = useState<AnonLog[] | null>(null);
  const [entityId, setEntityId] = useState('');
  const [entityType] = useState('beneficiary');
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/anonymizer');
    if (!res.ok) { setError(t('anonymizer.failedToLoadLogs')); return; }
    const data = await res.json() as { items: AnonLog[] };
    setLogs(data.items);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!entityId.trim()) return;
    setSubmitting(true);
    setSubmitMsg(null);
    const res = await fetch('/api/admin/anonymizer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
      body: JSON.stringify({ entityType, entityId: entityId.trim() }),
    });
    setSubmitting(false);
    if (!res.ok) {
      const body = await res.json() as { error?: { code?: string } };
      setSubmitMsg(`Error: ${body?.error?.code ?? 'unknown'}`);
      return;
    }
    setSubmitMsg(t('anonymizer.jobQueued'));
    setEntityId('');
    setTimeout(() => void load(), 2000);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>{t('anonymizer.anonymizeRecord')}</h2>
        <form onSubmit={submit} style={styles.form}>
          <div style={styles.row}>
            <label style={styles.fieldLabel}>
              {t('anonymizer.entityType')}
              <select style={styles.input} value={entityType} disabled>
                <option value="beneficiary">{t('anonymizer.beneficiary')}</option>
              </select>
            </label>
            <label style={styles.fieldLabel}>
              {t('anonymizer.entityIdLabel')}
              <input
                required
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
                style={styles.input}
                placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
              />
            </label>
          </div>
          {submitMsg && <p style={submitMsg.startsWith('Error') ? styles.error : styles.success}>{submitMsg}</p>}
          <div>
            <button type="submit" style={styles.submitBtn} disabled={submitting}>
              {submitting ? t('anonymizer.queuing') : t('anonymizer.anonymize')}
            </button>
          </div>
        </form>
      </section>

      <section style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>{t('anonymizer.auditLog')}</h2>
          <button type="button" style={styles.refreshBtn} onClick={() => void load()}>{t('anonymizer.refresh')}</button>
        </div>
        {error && <p style={styles.error}>{error}</p>}
        {!logs && <p style={styles.muted}>{t('anonymizer.loading')}</p>}
        {logs && logs.length === 0 && <p style={styles.muted}>{t('anonymizer.noRequests')}</p>}
        {logs && logs.length > 0 && (
          <table style={styles.table}>
            <thead>
              <tr>
                {[
                  t('anonymizer.columns.entityType'),
                  t('anonymizer.columns.entityId'),
                  t('anonymizer.columns.status'),
                  t('anonymizer.columns.fieldsRedacted'),
                  t('anonymizer.columns.requested'),
                  t('anonymizer.columns.completed'),
                ].map((h) => (
                  <th key={h} style={styles.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td style={styles.td}>{log.entityType}</td>
                  <td style={{ ...styles.td, fontFamily: 'monospace', fontSize: 12 }}>{log.entityId}</td>
                  <td style={styles.td}>
                    <span style={{ ...styles.badge, background: STATUS_COLOR[log.status] ?? '#6b7280' }}>
                      {log.status}
                    </span>
                  </td>
                  <td style={styles.td}>{log.fieldsRedacted.length > 0 ? log.fieldsRedacted.join(', ') : '—'}</td>
                  <td style={styles.td}>{new Date(log.createdAt).toLocaleString()}</td>
                  <td style={styles.td}>{log.completedAt ? new Date(log.completedAt).toLocaleString() : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  section: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 20, background: 'var(--color-bg)' },
  sectionHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { margin: '0 0 12px', fontSize: 16, fontWeight: 600 },
  form: { display: 'flex', flexDirection: 'column', gap: 12 },
  row: { display: 'flex', gap: 16 },
  fieldLabel: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14, color: 'var(--color-muted)', flex: 1 },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '7px 10px', fontSize: 14, color: 'var(--color-fg)' },
  submitBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 20px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  refreshBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '5px 12px', fontSize: 13, cursor: 'pointer' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: { textAlign: 'left', padding: '8px 10px', borderBottom: '2px solid var(--color-border)', fontWeight: 600, color: 'var(--color-muted)' },
  td: { padding: '8px 10px', borderBottom: '1px solid var(--color-border)' },
  badge: { display: 'inline-block', color: 'white', fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 4 },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px', margin: 0 },
  success: { color: '#065f46', fontSize: 13, background: '#ecfdf5', border: '1px solid #6ee7b7', borderRadius: 'var(--radius)', padding: '8px 10px', margin: 0 },
};
