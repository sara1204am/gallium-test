'use client';

import { useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { FileUpload } from 'primereact/fileupload';
import { Checkbox } from 'primereact/checkbox';
import { importAnalyze, importConfirm, type ImportAnalysis } from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { Btn, StepDots } from '../ui';

export interface ImportWizardProps {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}

export function ImportWizard({ open, onClose, onDone }: ImportWizardProps) {
  const toastRef = useTranslationsToast();
  const [step, setStep] = useState<1 | 2>(1);
  const [files, setFiles] = useState<File[]>([]);
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [applyNew, setApplyNew] = useState(true);
  const [applyModified, setApplyModified] = useState(true);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setStep(1);
    setFiles([]);
    setAnalysis(null);
    setApplyNew(true);
    setApplyModified(true);
    setBusy(false);
  };

  const handleAnalyze = async () => {
    if (files.length === 0) return;
    setBusy(true);
    try {
      const res = await importAnalyze(files);
      setAnalysis(res);
      setStep(2);
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Analyze failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async () => {
    if (!analysis || files.length === 0) return;
    setBusy(true);
    try {
      const filePayload = await Promise.all(
        files.map(async (f) => ({
          lang: f.name.replace(/\.json$/i, ''),
          json: JSON.parse(await f.text()),
        })),
      );
      const res = await importConfirm({
        files: filePayload,
        apply: { newKeys: applyNew, modified: applyModified },
      });
      toastRef.current?.show({
        severity: 'success',
        summary: 'Imported',
        detail: `Created ${res.keysCreated} keys, wrote ${res.valuesWritten} values.`,
        life: 3500,
      });
      onDone();
      reset();
      onClose();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Import failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      header="Import translations"
      visible={open}
      onHide={() => {
        reset();
        onClose();
      }}
      style={{ width: 640, maxWidth: '95vw' }}
      modal
      dismissableMask
    >
      <StepDots total={2} current={step - 1} />
      {step === 1 && (
        <div style={{ marginTop: 16 }}>
          <p style={{ fontSize: 13, color: 'var(--tm-text-2)' }}>
            Upload one JSON file per language. File name must match the lang code (e.g. <code>en.json</code>).
          </p>
          <FileUpload
            multiple
            accept="application/json"
            customUpload
            uploadHandler={(e) => setFiles(e.files)}
            onSelect={(e) => setFiles(e.files)}
            chooseLabel="Choose files"
            mode="advanced"
            maxFileSize={5_000_000}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <Btn variant="ghost" onClick={onClose}>
              Cancel
            </Btn>
            <Btn variant="primary" onClick={() => void handleAnalyze()} disabled={files.length === 0} loading={busy}>
              Analyze
            </Btn>
          </div>
        </div>
      )}
      {step === 2 && analysis && (
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Section
            title={`New keys (${analysis.newKeys.length})`}
            color="#16a34a"
            bg="#f0fdf4"
            checked={applyNew}
            onCheck={(v) => setApplyNew(v)}
            rows={analysis.newKeys}
          />
          <Section
            title={`Modified (${analysis.modified.length})`}
            color="#b45309"
            bg="#fffbeb"
            checked={applyModified}
            onCheck={(v) => setApplyModified(v)}
            rows={analysis.modified}
          />
          <Section title={`Unchanged (${analysis.unchanged})`} color="#6b7280" bg="#f9fafb" checked rows={[]} disabled />
          <Section
            title="Possible duplicates (coming in Phase 3)"
            color="#6d28d9"
            bg="#faf5ff"
            checked={false}
            disabled
            rows={analysis.possibleDuplicates}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 8 }}>
            <Btn variant="ghost" onClick={() => setStep(1)}>
              Back
            </Btn>
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn variant="ghost" onClick={onClose}>
                Cancel
              </Btn>
              <Btn variant="primary" onClick={() => void handleApply()} loading={busy}>
                Apply
              </Btn>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}

interface SectionProps {
  title: string;
  color: string;
  bg: string;
  checked: boolean;
  onCheck?: (v: boolean) => void;
  rows: Array<{ keyPath: string; lang: string; current: string | null; incoming: string }>;
  disabled?: boolean;
}

function Section({ title, color, bg, checked, onCheck, rows, disabled }: SectionProps) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ border: '1px solid var(--tm-border)', borderRadius: 8, overflow: 'hidden' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          width: '100%',
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: bg,
          border: 'none',
          cursor: 'pointer',
          fontFamily: 'var(--tm-font)',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {onCheck && (
            <Checkbox
              inputId={`section-${title}`}
              checked={checked}
              onChange={(e) => onCheck(Boolean(e.checked))}
              disabled={disabled}
              onClick={(e) => e.stopPropagation()}
            />
          )}
          <span style={{ color, fontWeight: 600, fontSize: 13 }}>{title}</span>
        </span>
      </button>
      {open && rows.length > 0 && (
        <div style={{ maxHeight: 200, overflowY: 'auto', padding: '8px 14px', fontSize: 12 }}>
          {rows.slice(0, 20).map((r) => (
            <div key={`${r.keyPath}|${r.lang}`} style={{ padding: '4px 0', borderBottom: '1px solid var(--tm-border-light)' }}>
              <code style={{ fontFamily: 'var(--tm-mono)', color: 'var(--tm-text-2)' }}>{r.keyPath}</code>
              <span style={{ color: 'var(--tm-text-3)', marginLeft: 6 }}>[{r.lang}]</span>
              {r.current !== null && <span style={{ textDecoration: 'line-through', color: '#dc2626', marginLeft: 6 }}>{r.current}</span>}
              <span style={{ color: '#16a34a', marginLeft: 6 }}>→ {r.incoming}</span>
            </div>
          ))}
          {rows.length > 20 && (
            <div style={{ color: 'var(--tm-text-3)', padding: '4px 0' }}>+ {rows.length - 20} more…</div>
          )}
        </div>
      )}
    </div>
  );
}
