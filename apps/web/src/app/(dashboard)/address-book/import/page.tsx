'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Steps } from 'primereact/steps';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Dropdown } from 'primereact/dropdown';
import { Toast } from 'primereact/toast';
import { Tag } from 'primereact/tag';
import {
  previewImport,
  confirmImport,
  importTemplateUrl,
  type ImportRow,
  type ImportPreviewResult,
  type ImportConfirmResult,
} from '@/lib/api/address-book';
import { fullWidthPage } from '@/components/full-width-page';

type Step = 0 | 1 | 2;
type Strategy = 'skip' | 'overwrite' | 'merge';

// ─── Step 0 — Upload ──────────────────────────────────────────────────────────

function UploadStep({ onNext }: { onNext: (result: ImportPreviewResult, file: File) => void }) {
  const t = useTranslations('dashboardPages');
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function processFile(file: File) {
    setError(null);
    setLoading(true);
    try {
      const result = await previewImport(file);
      onNext(result, file);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const file = files[0];
    if (file) processFile(file);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); onFiles(e.dataTransfer.files); }}
        onClick={() => inputRef.current?.click()}
        style={{
          border: `2px dashed ${dragging ? 'var(--color-primary)' : 'var(--color-border)'}`,
          borderRadius: 12, padding: 48, textAlign: 'center', cursor: 'pointer',
          background: dragging ? '#eff6ff' : undefined, transition: 'all 0.15s',
        }}
      >
        <i className="pi pi-upload" style={{ fontSize: 32, color: 'var(--color-muted)', marginBottom: 12, display: 'block' }} />
        <p style={{ margin: '0 0 8px', fontWeight: 500 }}>{t('addressBook.import.dropZone')}</p>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('addressBook.import.supportedFormats')}</p>
        <input ref={inputRef} type="file" accept=".csv,.xlsx,.vcf,.json" style={{ display: 'none' }} onChange={(e) => onFiles(e.target.files)} />
      </div>

      {loading && <p style={{ textAlign: 'center', color: 'var(--color-muted)' }}>{t('addressBook.import.parsing')}</p>}
      {error && <p style={{ color: '#dc2626', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '8px 12px', margin: 0 }}>{error}</p>}

      {/* Download templates */}
      <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 16 }}>
        <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 500 }}>{t('addressBook.import.downloadTemplates')}</p>
        <div style={{ display: 'flex', gap: 10 }}>
          <a href={importTemplateUrl('csv')} download style={TS.templateBtn}>
            <i className="pi pi-file" style={{ marginRight: 6 }} />{t('addressBook.import.csvTemplate')}
          </a>
          <a href={importTemplateUrl('xlsx')} download style={TS.templateBtn}>
            <i className="pi pi-file-excel" style={{ marginRight: 6 }} />{t('addressBook.import.excelTemplate')}
          </a>
        </div>
      </div>
    </div>
  );
}

// ─── Step 1 — Preview & Edit ──────────────────────────────────────────────────

function PreviewStep({
  result,
  strategy,
  onStrategyChange,
  onNext,
  onBack,
}: {
  result: ImportPreviewResult;
  strategy: Strategy;
  onStrategyChange: (s: Strategy) => void;
  onNext: (rows: ImportRow[]) => void;
  onBack: () => void;
}) {
  const t = useTranslations('dashboardPages');
  const STRATEGY_OPTS: Array<{ label: string; value: Strategy; description: string }> = [
    { label: t('addressBook.import.strategySkip'), value: 'skip', description: t('addressBook.import.strategySkipDesc') },
    { label: t('addressBook.import.strategyOverwrite'), value: 'overwrite', description: t('addressBook.import.strategyOverwriteDesc') },
    { label: t('addressBook.import.strategyMerge'), value: 'merge', description: t('addressBook.import.strategyMergeDesc') },
  ];
  const [rows, setRows] = useState<ImportRow[]>(result.rows);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<ImportRow | null>(null);

  function startEdit(idx: number) {
    setEditingIdx(idx);
    setEditDraft({ ...rows[idx]! });
  }

  function saveEdit() {
    if (editingIdx === null || !editDraft) return;
    setRows((prev) => prev.map((r, i) => i === editingIdx ? editDraft : r));
    setEditingIdx(null);
    setEditDraft(null);
  }

  function removeRow(idx: number) {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }

  const selectedStrategy = STRATEGY_OPTS.find((o) => o.value === strategy);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Parse errors */}
      {result.parseErrors.length > 0 && (
        <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 8, padding: '10px 14px' }}>
          <p style={{ margin: '0 0 6px', fontWeight: 500, fontSize: 13 }}>
            <i className="pi pi-exclamation-triangle" style={{ marginRight: 6 }} />
            {result.parseErrors.length} parse warning(s)
          </p>
          {result.parseErrors.slice(0, 5).map((e, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: parse error list is position-based
            <p key={i} style={{ margin: 0, fontSize: 12, color: '#92400e' }}>Line {e.line}: {e.message}</p>
          ))}
        </div>
      )}

      {/* Stats */}
      <div style={{ display: 'flex', gap: 16 }}>
        <div style={TS.stat}><div style={TS.statNum}>{result.total}</div><div style={TS.statLabel}>{t('addressBook.import.statTotal')}</div></div>
        <div style={TS.stat}><div style={TS.statNum}>{rows.length}</div><div style={TS.statLabel}>{t('addressBook.import.statToImport')}</div></div>
        <div style={TS.stat}><div style={TS.statNum}>{result.parseErrors.length}</div><div style={TS.statLabel}>{t('addressBook.import.statWarnings')}</div></div>
      </div>

      {/* Strategy */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label style={{ fontSize: 13, fontWeight: 500 }}>{t('addressBook.import.duplicateStrategy')}</label>
        <Dropdown
          value={strategy}
          options={STRATEGY_OPTS}
          optionLabel="label"
          optionValue="value"
          onChange={(e) => onStrategyChange(e.value as Strategy)}
          style={{ width: 280 }}
        />
        {selectedStrategy && <p style={{ margin: 0, fontSize: 12, color: 'var(--color-muted)' }}>{selectedStrategy.description}</p>}
      </div>

      {/* Editable preview table */}
      <DataTable value={rows} scrollable scrollHeight="400px" size="small" emptyMessage="No rows to import.">
        <Column header="First" field="firstName" style={{ minWidth: 100 }} />
        <Column header="Last" field="lastName" style={{ minWidth: 100 }} />
        <Column header="Email" field="email" style={{ minWidth: 160 }} body={(r: ImportRow) => r.email ?? '—'} />
        <Column header="Phone" field="phone" style={{ minWidth: 120 }} body={(r: ImportRow) => r.phone ?? '—'} />
        <Column header="Org" field="organization" style={{ minWidth: 130 }} body={(r: ImportRow) => r.organization ?? '—'} />
        <Column header="Tags" style={{ minWidth: 120 }} body={(r: ImportRow) => (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
            {(r.tags ?? []).map((t) => <Tag key={t} value={t} style={{ fontSize: 10 }} />)}
          </div>
        )} />
        <Column header="" style={{ minWidth: 100 }} body={(_r: ImportRow, opts) => (
          <div style={{ display: 'flex', gap: 4 }}>
            <Button icon="pi pi-pencil" size="small" text onClick={() => startEdit(opts.rowIndex)} tooltip="Edit" />
            <Button icon="pi pi-trash" size="small" text severity="danger" onClick={() => removeRow(opts.rowIndex)} tooltip="Remove" />
          </div>
        )} />
      </DataTable>

      {/* Inline edit dialog */}
      {editingIdx !== null && editDraft && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex',
          alignItems: 'center', justifyContent: 'center', zIndex: 200,
        }}>
          <div style={{ background: 'var(--color-bg)', borderRadius: 12, padding: 24, width: 480, maxWidth: '95vw', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ margin: 0 }}>Edit row {editingIdx + 1}</h3>
            {(['firstName', 'lastName', 'email', 'phone', 'organization', 'address', 'notes'] as const).map((k) => (
              <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 12, fontWeight: 500, textTransform: 'capitalize' }}>{k}</label>
                <input
                  type="text"
                  value={(editDraft[k] as string | undefined) ?? ''}
                  onChange={(e) => setEditDraft((d) => d ? { ...d, [k]: e.target.value || undefined } : d)}
                  style={{ padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 }}
                />
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
              <Button label="Cancel" severity="secondary" outlined onClick={() => { setEditingIdx(null); setEditDraft(null); }} size="small" />
              <Button label="Save" onClick={saveEdit} size="small" />
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <Button label={t('addressBook.import.back')} severity="secondary" outlined onClick={onBack} />
        <Button label={t('addressBook.import.importCount', { count: rows.length })} icon="pi pi-check" onClick={() => onNext(rows)} disabled={!rows.length} />
      </div>
    </div>
  );
}

// ─── Step 2 — Result ──────────────────────────────────────────────────────────

function ResultStep({ result }: { result: ImportConfirmResult }) {
  const router = useRouter();
  const t = useTranslations('dashboardPages');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20, padding: '32px 0' }}>
      <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <i className="pi pi-check" style={{ fontSize: 28, color: '#16a34a' }} />
      </div>
      <h2 style={{ margin: 0 }}>{t('addressBook.import.complete')}</h2>
      <div style={{ display: 'flex', gap: 24 }}>
        <div style={{ ...TS.stat, textAlign: 'center' }}><div style={{ ...TS.statNum, color: '#16a34a' }}>{result.created}</div><div style={TS.statLabel}>{t('addressBook.import.created')}</div></div>
        <div style={{ ...TS.stat, textAlign: 'center' }}><div style={{ ...TS.statNum, color: '#2563eb' }}>{result.updated}</div><div style={TS.statLabel}>{t('addressBook.import.updated')}</div></div>
        <div style={{ ...TS.stat, textAlign: 'center' }}><div style={{ ...TS.statNum, color: '#9ca3af' }}>{result.skipped}</div><div style={TS.statLabel}>{t('addressBook.import.skipped')}</div></div>
      </div>
      <Button label={t('addressBook.import.goToAddressBook')} icon="pi pi-arrow-left" onClick={() => router.push('/address-book')} />
    </div>
  );
}

// ─── Wizard shell ─────────────────────────────────────────────────────────────

export default function ImportWizardPage() {
  const t = useTranslations('dashboardPages');
  const STEPS = [
    { label: t('addressBook.import.stepUpload') },
    { label: t('addressBook.import.stepPreview') },
    { label: t('addressBook.import.stepConfirm') },
  ];
  const toast = useRef<Toast>(null);
  const [step, setStep] = useState<Step>(0);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [strategy, setStrategy] = useState<Strategy>('skip');
  const [result, setResult] = useState<ImportConfirmResult | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function handleConfirm(rows: ImportRow[]) {
    setConfirming(true);
    try {
      const res = await confirmImport(rows, { strategy });
      setResult(res);
      setStep(2);
    } catch {
      toast.current?.show({ severity: 'error', summary: t('addressBook.import.failed'), detail: t('addressBook.import.failedDetail'), life: 4000 });
    } finally {
      setConfirming(false);
    }
  }

  return (
    <main style={fullWidthPage}>
      <Toast ref={toast} />
      <p style={{ margin: '0 0 16px', color: 'var(--color-muted)', fontSize: 13 }}>
        <Link href="/address-book">{t('addressBook.title')}</Link> / {t('addressBook.import.title')}
      </p>
      <h1 style={{ margin: '0 0 28px', fontSize: 22, fontWeight: 700 }}>{t('addressBook.import.title')}</h1>

      <Steps model={STEPS} activeIndex={step} style={{ marginBottom: 32 }} />

      {step === 0 && (
        <UploadStep
          onNext={(res, _file) => {
            setPreview(res);
            setStep(1);
          }}
        />
      )}

      {step === 1 && preview && (
        <PreviewStep
          result={preview}
          strategy={strategy}
          onStrategyChange={setStrategy}
          onNext={(rows) => handleConfirm(rows)}
          onBack={() => setStep(0)}
        />
      )}

      {step === 1 && confirming && (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <i className="pi pi-spin pi-spinner" style={{ fontSize: 32, color: 'var(--color-primary)' }} />
          <p>{t('addressBook.import.importing')}</p>
        </div>
      )}

      {step === 2 && result && <ResultStep result={result} />}
    </main>
  );
}

// ─── Local styles ─────────────────────────────────────────────────────────────

const TS: Record<string, React.CSSProperties> = {
  templateBtn: {
    display: 'inline-flex', alignItems: 'center', padding: '6px 14px', fontSize: 13,
    border: '1px solid var(--color-border)', borderRadius: 6, textDecoration: 'none', color: 'var(--color-fg)',
  },
  stat: { background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '12px 20px', flex: 1 },
  statNum: { fontSize: 24, fontWeight: 700 },
  statLabel: { fontSize: 12, color: 'var(--color-muted)' },
};
