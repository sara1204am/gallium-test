'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useWebSocket } from '@/hooks/useWebSocket';

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const p of document.cookie.split(';')) {
    const [k, ...v] = p.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(v.join('='));
  }
  return '';
}

interface EntityDef {
  entityType: string;
  label: string;
  description?: string;
  fields: Array<{ name: string; label: string; type: string; required?: boolean; unique?: boolean }>;
}

interface UploadResult {
  batchId: string;
  columns: string[];
  mapping: Record<string, string>;
  totalRows: number;
  previewRows: Array<Record<string, string>>;
  entityType: string;
  entityFields: string[];
}

interface ConfirmResult {
  batchId: string;
  jobId: string;
  status: string;
}

type Step = 'select' | 'upload' | 'mapping' | 'confirm' | 'done';

interface TablesResponse {
  entities: EntityDef[];
}

// ─── Step 0: Select entity ─────────────────────────────────────────────────────
function EntitySelectStep({
  selected,
  onSelected,
}: {
  selected: string | null;
  onSelected: (entity: EntityDef) => void;
}) {
  const t = useTranslations('adminPages');
  const [entities, setEntities] = useState<EntityDef[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/admin/import/tables')
      .then((r) => r.json() as Promise<TablesResponse>)
      .then((d) => setEntities(d.entities))
      .catch(() => setEntities([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <section style={styles.section}><p style={styles.muted}>{t('import.loadingTables')}</p></section>;

  if (entities.length === 0) {
    return (
      <section style={styles.section}>
        <h2 style={styles.stepTitle}>{t('import.noTablesTitle')}</h2>
        <p style={styles.muted}>{t('import.noTablesDesc')}</p>
      </section>
    );
  }

  return (
    <section style={styles.section}>
      <h2 style={styles.stepTitle}>{t('import.step0Title')}</h2>
      <p style={styles.muted}>{t('import.step0Desc')}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {entities.map((entity) => (
          <div
            key={entity.entityType}
            style={{
              ...styles.radioCard,
              ...(selected === entity.entityType ? styles.radioCardActive : {}),
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', flex: 1, cursor: 'pointer' }}>
              <input
                type="radio"
                name="entityType"
                value={entity.entityType}
                checked={selected === entity.entityType}
                onChange={() => onSelected(entity)}
                style={{ marginRight: 10 }}
              />
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{entity.label}</div>
                {entity.description && <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{entity.description}</div>}
              </div>
            </label>
            <a
              href={`/api/admin/import/sample/${entity.entityType}`}
              download
              style={styles.sampleBtn}
              onClick={(e) => e.stopPropagation()}
              title={t('import.downloadSampleCsv')}
            >
              {t('import.downloadCsv')}
            </a>
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── Step 1: Upload ───────────────────────────────────────────────────────────
function UploadStep({
  entityType,
  onUploaded,
  onBack,
}: {
  entityType: string;
  onUploaded: (r: UploadResult) => void;
  onBack: () => void;
}) {
  const t = useTranslations('adminPages');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('entityType', entityType);
    const res = await fetch('/api/admin/import', {
      method: 'POST',
      headers: { 'X-CSRF-Token': readCsrf() },
      body: fd,
    });
    setBusy(false);
    if (!res.ok) {
      const b = await res.json() as { error?: { code?: string } };
      setError(b?.error?.code ?? 'upload_failed');
      return;
    }
    const data = await res.json() as UploadResult;
    onUploaded(data);
  }

  return (
    <section style={styles.section}>
      <h2 style={styles.stepTitle}>{t('import.step1Title')}</h2>
      <p style={styles.muted}>{t('import.targetLabel')}: <strong>{entityType}</strong></p>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <label style={styles.fieldLabel}>
          {t('import.csvFileLabel')}
          <input
            type="file"
            accept=".csv"
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            style={styles.fileInput}
          />
        </label>
        {error && <p style={styles.error}>{error}</p>}
        <div style={styles.actions}>
          <button type="button" style={styles.secondaryBtn} onClick={onBack}>{t('import.back')}</button>
          <button type="submit" style={styles.primaryBtn} disabled={busy || !file}>
            {busy ? t('import.uploading') : t('import.uploadAndDetect')}
          </button>
        </div>
      </form>
    </section>
  );
}

// ─── Step 2: Review mapping ───────────────────────────────────────────────────
function MappingStep({
  result,
  entityDef,
  onConfirmed,
  onBack,
}: {
  result: UploadResult;
  entityDef: EntityDef;
  onConfirmed: (mapping: Record<string, string>, upsertKey: string | undefined, r: ConfirmResult) => void;
  onBack: () => void;
}) {
  const t = useTranslations('adminPages');
  const [mapping, setMapping] = useState<Record<string, string>>(result.mapping);
  const [upsertKey, setUpsertKey] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uniqueFields = entityDef.fields.filter((f) => f.unique);

  const setField = (field: string, col: string) => {
    setMapping((prev) => {
      if (!col) {
        const { [field]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [field]: col };
    });
  };

  async function confirm() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/import/${result.batchId}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
      body: JSON.stringify({ mapping, upsertKey: upsertKey || undefined }),
    });
    setBusy(false);
    if (!res.ok) {
      const b = await res.json() as { error?: { code?: string } };
      setError(b?.error?.code ?? 'confirm_failed');
      return;
    }
    const data = await res.json() as ConfirmResult;
    onConfirmed(mapping, upsertKey || undefined, data);
  }

  return (
    <section style={styles.section}>
      <h2 style={styles.stepTitle}>{t('import.step2Title')}</h2>
      <p style={styles.muted}>{t('import.step2Desc')}</p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
        {entityDef.fields.map((field) => (
          <div key={field.name} style={styles.mappingRow}>
            <span style={styles.fieldName}>{field.name}</span>
            {field.required && <span style={{ color: '#dc2626', fontSize: 11 }}>*</span>}
            <span style={styles.arrow}>←</span>
            <select
              value={mapping[field.name] ?? ''}
              onChange={(e) => setField(field.name, e.target.value)}
              style={styles.select}
            >
              <option value="">{t('import.skipField')}</option>
              {result.columns.map((col) => (
                <option key={col} value={col}>{col}</option>
              ))}
            </select>
          </div>
        ))}
      </div>

      {uniqueFields.length > 0 && (
        <div style={{ marginBottom: 16, padding: '12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)' }}>
          <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
            {t('import.upsertKeyLabel')}
          </label>
          <p style={{ fontSize: 12, color: 'var(--color-muted)', margin: '0 0 8px' }}>
            {t('import.upsertKeyDesc')}
          </p>
          <select
            value={upsertKey}
            onChange={(e) => setUpsertKey(e.target.value)}
            style={styles.select}
          >
            <option value="">{t('import.noUpsert')}</option>
            {uniqueFields.map((f) => (
              <option key={f.name} value={f.name}>{f.label} ({f.name})</option>
            ))}
          </select>
        </div>
      )}

      <h3 style={{ fontSize: 14, fontWeight: 600, margin: '0 0 8px' }}>{t('import.csvPreview')}</h3>
      <div style={{ overflowX: 'auto', marginBottom: 16 }}>
        <table style={styles.table}>
          <thead>
            <tr>{result.columns.map((c) => <th key={c} style={styles.th}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {result.previewRows.map((row, i) => (
              <tr key={i}>
                {result.columns.map((c) => <td key={c} style={styles.td}>{row[c] ?? ''}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p style={styles.muted}>{t('import.totalRows', { count: result.totalRows })}</p>

      {error && <p style={styles.error}>{error}</p>}

      <div style={styles.actions}>
        <button type="button" style={styles.secondaryBtn} onClick={onBack} disabled={busy}>{t('import.back')}</button>
        <button type="button" style={styles.primaryBtn} onClick={confirm} disabled={busy}>
          {busy ? t('import.submitting') : t('import.confirmImport')}
        </button>
      </div>
    </section>
  );
}

// ─── Step 3: Done ─────────────────────────────────────────────────────────────
function DoneStep({
  batchId,
  jobId,
  entityType,
  onRollback,
  onReset,
}: {
  batchId: string;
  jobId: string;
  entityType: string;
  onRollback: () => void;
  onReset: () => void;
}) {
  const t = useTranslations('adminPages');
  const [rolling, setRolling] = useState(false);
  const [rolled, setRolled] = useState(false);
  const [completed, setCompleted] = useState<{
    importedCount: number;
    updatedCount?: number;
    failedCount: number;
    total: number;
  } | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const completedRef = useRef(completed);
  completedRef.current = completed;

  useWebSocket({
    onMessage: (event, payload) => {
      if (completedRef.current) return;
      const p = payload as Record<string, unknown>;
      if (event === 'job:done' && p?.jobId === jobId) {
        setCompleted(p?.result as typeof completed);
      }
    },
    onStatusChange: (status) => {
      setWsConnected(status === 'connected');
    },
  });

  useEffect(() => {
    if (completed) return;
    let dead = false;
    async function poll() {
      try {
        const res = await fetch('/api/admin/import');
        const data = await res.json() as { batches: Array<{ id: string; status: string; importedCount: number; failedCount: number; totalRows: number }> };
        const batch = data.batches?.find((b) => b.id === batchId);
        if (batch && ['DONE', 'PARTIAL', 'FAILED'].includes(batch.status)) {
          if (!dead) {
            setCompleted({
              importedCount: batch.importedCount,
              failedCount: batch.failedCount,
              total: batch.totalRows,
            });
          }
        }
      } catch { /* ignore */ }
    }
    poll();
    const interval = setInterval(poll, 5000);
    return () => { dead = true; clearInterval(interval); };
  }, [batchId, completed]);

  async function rollback() {
    if (!confirm(t('import.rollbackConfirm', { entityType, batchId }))) return;
    setRolling(true);
    await fetch(`/api/admin/import/${batchId}/rollback`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': readCsrf() },
    });
    setRolling(false);
    setRolled(true);
    onRollback();
  }

  if (completed) {
    const ok = completed.total - completed.failedCount;
    return (
      <section style={styles.section}>
        <h2 style={{ ...styles.stepTitle, color: completed.failedCount === completed.total ? 'var(--color-danger)' : '#065f46' }}>
          {completed.failedCount === completed.total ? t('import.importFailed') : t('import.importComplete')}
        </h2>
        <div style={{ fontSize: 13, lineHeight: 1.7 }}>
          <p style={{ margin: '0 0 4px' }}>
            {t('import.totalRowsResult', { count: completed.total })}
          </p>
          <p style={{ margin: '0 0 4px', color: '#065f46' }}>
            {t('import.createdCount', { count: completed.importedCount })}
          </p>
          {completed.updatedCount != null && completed.updatedCount > 0 && (
            <p style={{ margin: '0 0 4px', color: '#2563eb' }}>
              {t('import.updatedCount', { count: completed.updatedCount })}
            </p>
          )}
          {completed.failedCount > 0 && (
            <p style={{ margin: '0 0 4px', color: '#dc2626' }}>
              {t('import.failedCount', { count: completed.failedCount })}
            </p>
          )}
        </div>
        <p style={styles.muted}>{t('import.batchId')}: <code>{batchId}</code></p>
        {rolled && <p style={{ color: '#065f46', fontSize: 13 }}>{t('import.rollbackComplete')}</p>}
        <div style={{ ...styles.actions, marginTop: 12 }}>
          {ok > 0 && (
            <button type="button" style={styles.dangerBtn} onClick={rollback} disabled={rolling || rolled}>
              {rolling ? t('import.rollingBack') : t('import.rollbackBatch')}
            </button>
          )}
          <button type="button" style={styles.primaryBtn} onClick={onReset}>{t('import.importAnotherFile')}</button>
        </div>
      </section>
    );
  }

  return (
    <section style={styles.section}>
      <h2 style={styles.stepTitle}>{t('import.inProgress')}</h2>
      <p style={styles.muted}>
        {t('import.jobRunning', { jobId, entityType })}
      </p>
      <p style={styles.muted}>
        {wsConnected
          ? <span style={{ color: '#065f46' }}>{t('import.wsConnected')}</span>
          : <span style={{ color: '#a16207' }}>{t('import.wsConnecting')}</span>
        }
      </p>
      <p style={styles.muted}>{t('import.batchId')}: <code>{batchId}</code></p>
      {rolled && <p style={{ color: '#065f46', fontSize: 13 }}>{t('import.rollbackComplete')}</p>}
      <div style={styles.actions}>
        <button type="button" style={styles.primaryBtn} onClick={onReset}>{t('import.importAnotherFile')}</button>
      </div>
    </section>
  );
}

// ─── Wizard ───────────────────────────────────────────────────────────────────
export function ImportClient() {
  const t = useTranslations('adminPages');
  const [step, setStep] = useState<Step>('select');
  const [selectedEntity, setSelectedEntity] = useState<EntityDef | null>(null);
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [confirmResult, setConfirmResult] = useState<ConfirmResult | null>(null);

  const stepLabels: Record<Step, string> = {
    select: t('import.steps.select'),
    upload: t('import.steps.upload'),
    mapping: t('import.steps.mapping'),
    confirm: t('import.steps.confirm'),
    done: t('import.steps.done'),
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={styles.stepBar}>
        {([
          { key: 'select', label: stepLabels.select },
          { key: 'upload', label: stepLabels.upload },
          { key: 'mapping', label: stepLabels.mapping },
          { key: 'confirm', label: stepLabels.confirm },
        ] as { key: Step; label: string }[]).map(({ key, label }) => (
          <span
            key={key}
            style={{
              ...styles.stepDot,
              ...(step === key || (step === 'done' && key === 'confirm') ? styles.stepDotActive : {}),
            }}
          >
            {label}
          </span>
        ))}
      </div>

      {step === 'select' && (
        <EntitySelectStep
          selected={selectedEntity?.entityType ?? null}
          onSelected={(entity) => {
            setSelectedEntity(entity);
            setStep('upload');
          }}
        />
      )}

      {step === 'upload' && selectedEntity && (
        <UploadStep
          entityType={selectedEntity.entityType}
          onUploaded={(r) => {
            setUploadResult(r);
            setStep('mapping');
          }}
          onBack={() => setStep('select')}
        />
      )}

      {step === 'mapping' && uploadResult && selectedEntity && (
        <MappingStep
          result={uploadResult}
          entityDef={selectedEntity}
          onConfirmed={(_, __, r) => {
            setConfirmResult(r);
            setStep('done');
          }}
          onBack={() => setStep('upload')}
        />
      )}

      {step === 'done' && confirmResult && selectedEntity && (
        <DoneStep
          batchId={confirmResult.batchId}
          jobId={confirmResult.jobId}
          entityType={selectedEntity.label}
          onRollback={() => undefined}
          onReset={() => {
            setStep('select');
            setSelectedEntity(null);
            setUploadResult(null);
            setConfirmResult(null);
          }}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  section: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '20px 24px', background: 'var(--color-bg)' },
  stepTitle: { margin: '0 0 14px', fontSize: 17, fontWeight: 600 },
  stepBar: { display: 'flex', gap: 24, padding: '10px 0', borderBottom: '1px solid var(--color-border)', marginBottom: 8 },
  stepDot: { fontSize: 13, color: 'var(--color-muted)', padding: '4px 12px', borderRadius: 20 },
  stepDotActive: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', fontWeight: 600 },
  fieldLabel: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14, color: 'var(--color-muted)' },
  fileInput: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '7px 10px', fontSize: 14 },
  mappingRow: { display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 },
  fieldName: { width: 140, fontWeight: 500, fontFamily: 'monospace', fontSize: 13 },
  arrow: { color: 'var(--color-muted)', flexShrink: 0 },
  select: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '5px 8px', fontSize: 14, flex: 1, maxWidth: 280 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
  th: { textAlign: 'left', padding: '6px 8px', borderBottom: '2px solid var(--color-border)', fontWeight: 600, color: 'var(--color-muted)', whiteSpace: 'nowrap' },
  td: { padding: '5px 8px', borderBottom: '1px solid var(--color-border)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  actions: { display: 'flex', gap: 12, marginTop: 4 },
  primaryBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 20px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  secondaryBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 16px', fontSize: 14, cursor: 'pointer' },
  dangerBtn: { background: '#dc2626', color: 'white', border: 'none', borderRadius: 'var(--radius)', padding: '8px 16px', fontSize: 14, cursor: 'pointer' },
  muted: { color: 'var(--color-muted)', fontSize: 13, margin: '0 0 8px' },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px', margin: 0 },
  radioCard: {
    display: 'flex',
    alignItems: 'center',
    padding: '12px 16px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    cursor: 'pointer',
    transition: 'border-color 0.15s',
  },
  radioCardActive: {
    borderColor: 'var(--color-primary)',
    background: 'var(--color-primary-bg)',
  },
  sampleBtn: {
    background: 'transparent',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '5px 12px',
    fontSize: 12,
    cursor: 'pointer',
    textDecoration: 'none',
    color: 'var(--color-muted)',
    flexShrink: 0,
    whiteSpace: 'nowrap',
  },
};
