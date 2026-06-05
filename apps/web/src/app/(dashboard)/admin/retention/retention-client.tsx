'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

interface RetentionPolicy {
  id: string;
  model: string;
  label: string;
  days: number;
  action: string;
  enabled: boolean;
  createdAt: string;
  lastRun: { deletedCount: number; ranAt: string } | null;
}

const SUPPORTED_MODELS = [
  'comms_log', 'audit_access_log', 'entity_audit_log',
  'ai_prompt_log', 'dms_log', 'retention_audit_log',
];

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const p of document.cookie.split(';')) {
    const [k, ...v] = p.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(v.join('='));
  }
  return '';
}

export function RetentionClient() {
  const t = useTranslations('adminPages');
  const [policies, setPolicies] = useState<RetentionPolicy[] | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/retention');
    if (!res.ok) { setError(t('retention.failedToLoad')); return; }
    const data = await res.json() as { policies: RetentionPolicy[] };
    setPolicies(data.policies);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function toggleEnabled(id: string, enabled: boolean) {
    await fetch(`/api/admin/retention/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
      body: JSON.stringify({ enabled }),
    });
    void load();
  }

  async function deletePolicy(id: string) {
    if (!confirm(t('retention.deleteConfirm'))) return;
    await fetch(`/api/admin/retention/${id}`, {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': readCsrf() },
    });
    void load();
  }

  if (error) return <p style={styles.error}>{error}</p>;
  if (!policies) return <p style={styles.muted}>{t('retention.loading')}</p>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={styles.toolbar}>
        <button type="button" style={styles.addBtn} onClick={() => setShowCreate(true)}>
          {t('retention.newPolicy')}
        </button>
      </div>

      {showCreate && (
        <CreatePolicyForm
          onCreated={() => { setShowCreate(false); void load(); }}
          onCancel={() => setShowCreate(false)}
        />
      )}

      {policies.length === 0 && !showCreate && <p style={styles.muted}>{t('retention.noPolicies')}</p>}

      {policies.map((p) => (
        <div key={p.id} style={styles.card}>
          <div style={styles.cardHeader}>
            <div>
              <span style={styles.label}>{p.label}</span>
              <span style={styles.model}>{p.model}</span>
            </div>
            <div style={styles.cardActions}>
              <button
                type="button"
                style={{ ...styles.toggleBtn, opacity: p.enabled ? 1 : 0.5 }}
                onClick={() => void toggleEnabled(p.id, !p.enabled)}
              >
                {p.enabled ? t('retention.enabled') : t('retention.disabled')}
              </button>
              <button type="button" style={styles.deleteBtn} onClick={() => void deletePolicy(p.id)}>
                {t('retention.delete')}
              </button>
            </div>
          </div>
          <div style={styles.cardBody}>
            <span style={styles.meta}>{t('retention.purgeAfter', { days: p.days, action: p.action })}</span>
            {p.lastRun ? (
              <span style={styles.meta}>
                {t('retention.lastRun', { date: new Date(p.lastRun.ranAt).toLocaleString(), count: p.lastRun.deletedCount })}
              </span>
            ) : (
              <span style={styles.meta}>{t('retention.neverRun')}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function CreatePolicyForm({ onCreated, onCancel }: { onCreated: () => void; onCancel: () => void }) {
  const t = useTranslations('adminPages');
  const [model, setModel] = useState(SUPPORTED_MODELS[0]!);
  const [label, setLabel] = useState('');
  const [days, setDays] = useState('90');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const res = await fetch('/api/admin/retention', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
      body: JSON.stringify({ model, label, days: Number(days), action: 'delete', enabled: true }),
    });
    setBusy(false);
    if (!res.ok) { setErr(t('retention.failedToCreate')); return; }
    onCreated();
  }

  return (
    <form onSubmit={submit} style={styles.form}>
      <h3 style={styles.formTitle}>{t('retention.newPolicyTitle')}</h3>
      <label style={styles.fieldLabel}>
        {t('retention.form.model')}
        <select value={model} onChange={(e) => setModel(e.target.value)} style={styles.input}>
          {SUPPORTED_MODELS.map((m) => <option key={m}>{m}</option>)}
        </select>
      </label>
      <label style={styles.fieldLabel}>
        {t('retention.form.label')}
        <input required value={label} onChange={(e) => setLabel(e.target.value)} style={styles.input} placeholder={t('retention.form.labelPlaceholder')} />
      </label>
      <label style={styles.fieldLabel}>
        {t('retention.form.retainDays')}
        <input required type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} style={styles.input} />
      </label>
      {err && <p style={styles.error}>{err}</p>}
      <div style={styles.formActions}>
        <button type="button" style={styles.cancelBtn} onClick={onCancel} disabled={busy}>{t('retention.form.cancel')}</button>
        <button type="submit" style={styles.addBtn} disabled={busy}>{busy ? t('retention.form.saving') : t('retention.form.create')}</button>
      </div>
    </form>
  );
}

const styles: Record<string, React.CSSProperties> = {
  toolbar: { display: 'flex', justifyContent: 'flex-end' },
  addBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 16px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  card: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '14px 16px', background: 'var(--color-bg)' },
  cardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  cardBody: { display: 'flex', flexDirection: 'column', gap: 4 },
  cardActions: { display: 'flex', gap: 8 },
  label: { fontWeight: 600, fontSize: 15, marginRight: 8 },
  model: { fontSize: 12, color: 'var(--color-muted)', background: 'var(--color-surface, #f3f4f6)', padding: '2px 8px', borderRadius: 4 },
  meta: { fontSize: 13, color: 'var(--color-muted)' },
  toggleBtn: { fontSize: 12, border: '1px solid var(--color-border)', borderRadius: 4, padding: '3px 10px', cursor: 'pointer', background: 'transparent' },
  deleteBtn: { fontSize: 12, border: '1px solid #fca5a5', borderRadius: 4, padding: '3px 10px', cursor: 'pointer', background: 'transparent', color: 'var(--color-danger, #dc2626)' },
  form: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 20, background: 'var(--color-bg)', display: 'flex', flexDirection: 'column', gap: 14 },
  formTitle: { margin: 0, fontSize: 16, fontWeight: 600 },
  fieldLabel: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14, color: 'var(--color-muted)' },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '7px 10px', fontSize: 14, color: 'var(--color-fg)' },
  formActions: { display: 'flex', gap: 10, justifyContent: 'flex-end' },
  cancelBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '7px 16px', fontSize: 14, cursor: 'pointer' },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px', margin: 0 },
};
