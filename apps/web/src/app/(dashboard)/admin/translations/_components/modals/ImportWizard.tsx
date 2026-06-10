'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { FileUpload } from 'primereact/fileupload';
import { Checkbox } from 'primereact/checkbox';
import {
  AIConfigurationError,
  aiGenerateBatch,
  aiMergeSuggest,
  importAnalyze,
  importConfirm,
  listKeys,
  type AIMergePair,
  type ImportAnalysis,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { useAIJobsStore } from '../../_hooks/useAIJobsStore';
import { Btn, Icon, StepDots } from '../ui';

export interface ImportWizardProps {
  open: boolean;
  onClose: () => void;
  /** Active languages to surface in the Step 3 auto-fill list. */
  languages: Array<{ code: string; name: string; isBase: boolean }>;
  onDone: () => void;
  /** Called when an AI auto-fill batch finishes — opens the bulk-review dialog. */
  onBatchReady?: (batchId: string) => void;
}

export function ImportWizard({
  open,
  onClose,
  onDone,
  languages,
  onBatchReady,
}: ImportWizardProps) {
  const toastRef = useTranslationsToast();
  const startJob = useAIJobsStore((s) => s.start);
  const tImport = useTranslations('translationManager.modals.import');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [files, setFiles] = useState<File[]>([]);
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [applyNew, setApplyNew] = useState(true);
  const [applyModified, setApplyModified] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mergePairs, setMergePairs] = useState<AIMergePair[]>([]);
  const [mergeLoading, setMergeLoading] = useState(false);
  const [ignoredPairs, setIgnoredPairs] = useState<Set<string>>(new Set());
  /** Tracks which incoming keyPaths the user merged into existing keys
   *  (so the importer skips creating new rows for them). */
  const [mergedIncoming, setMergedIncoming] = useState<Set<string>>(new Set());
  /** Step 3 — auto-fill selection. */
  const [autofillLangs, setAutofillLangs] = useState<Record<string, boolean>>({});
  const [reviewBeforeSaving, setReviewBeforeSaving] = useState(true);
  /** Per-lang count of incoming keyPaths missing translations after import. */
  const [missingPerLang, setMissingPerLang] = useState<Record<string, number>>({});
  /** Incoming key IDs the auto-fill should target. */
  const [autofillKeyIds, setAutofillKeyIds] = useState<string[]>([]);

  const reset = () => {
    setStep(1);
    setFiles([]);
    setAnalysis(null);
    setApplyNew(true);
    setApplyModified(true);
    setBusy(false);
    setMergePairs([]);
    setIgnoredPairs(new Set());
    setMergedIncoming(new Set());
    setAutofillLangs({});
    setReviewBeforeSaving(true);
    setMissingPerLang({});
    setAutofillKeyIds([]);
  };

  const handleAnalyze = async () => {
    if (files.length === 0) return;
    setBusy(true);
    try {
      const res = await importAnalyze(files);
      setAnalysis(res);
      setStep(2);
      // Fire-and-forget AI merge-suggest with EN samples from the new keys
      // (we use the first lang's incoming values as the comparable string).
      setMergeLoading(true);
      const incoming = res.newKeys
        .map((n) => ({ keyPath: n.keyPath, value: n.incoming }))
        .slice(0, 100);
      if (incoming.length > 0) {
        try {
          const mergeRes = await aiMergeSuggest({ incoming });
          setMergePairs(mergeRes.pairs);
        } catch (e) {
          // 503 ai_not_configured → silent; banner shown in section.
          if (e instanceof AIConfigurationError) {
            setMergePairs([]);
          } else {
            toastRef.current?.show({
              severity: 'warn',
              summary: tImport('toastMergeSkipped'),
              detail: e instanceof Error ? e.message : tImport('unknown'),
              life: 3500,
            });
          }
        }
      }
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: tImport('toastAnalyzeFailed'),
        detail: e instanceof Error ? e.message : tImport('unknown'),
        life: 4000,
      });
    } finally {
      setBusy(false);
      setMergeLoading(false);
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
        summary: tImport('toastImported'),
        detail: tImport('toastImportedDetail', {
          keys: res.keysCreated,
          values: res.valuesWritten,
        }),
        life: 3500,
      });
      onDone();
      // Auto-fill assessment — fetch the imported keyPaths back as DB rows,
      // compute which active langs are still missing translations.
      const importedKeyPaths = analysis.newKeys
        .map((n) => n.keyPath)
        .filter((p) => !mergedIncoming.has(p));
      const importedSet = new Set(importedKeyPaths);
      let needAutofill = false;
      if (importedKeyPaths.length > 0 && languages.length > 0) {
        const keysRes = await listKeys({ pageSize: 200 });
        const importedKeys = keysRes.keys.filter((k) => importedSet.has(k.keyPath));
        const perLang: Record<string, number> = {};
        for (const l of languages) {
          if (l.isBase) continue;
          let missing = 0;
          for (const k of importedKeys) {
            const v = k.values[l.code];
            if (!v?.value) missing += 1;
          }
          perLang[l.code] = missing;
        }
        if (Object.values(perLang).some((n) => n > 0)) {
          needAutofill = true;
          setMissingPerLang(perLang);
          setAutofillKeyIds(importedKeys.map((k) => k.id));
          const presel: Record<string, boolean> = {};
          for (const [code, n] of Object.entries(perLang)) presel[code] = n > 0;
          setAutofillLangs(presel);
        }
      }
      if (needAutofill) {
        setStep(3);
      } else {
        reset();
        onClose();
      }
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: tImport('toastImportFailed'),
        detail: e instanceof Error ? e.message : tImport('unknown'),
        life: 4000,
      });
    } finally {
      setBusy(false);
    }
  };

  // ─── Step 3 — auto-fill submission ─────────────────────────────────────
  const handleAutofillGenerate = async () => {
    const targetLangs = Object.entries(autofillLangs)
      .filter(([, v]) => v)
      .map(([code]) => code);
    if (targetLangs.length === 0 || autofillKeyIds.length === 0) {
      reset();
      onClose();
      return;
    }
    setBusy(true);
    try {
      const res = await aiGenerateBatch({ keyIds: autofillKeyIds, targetLangs });
      startJob({
        jobId: res.jobId,
        kind: 'generate-translations',
        label: tImport('autofillJobLabel', { count: res.count }),
        progress: 0,
        state: 'waiting',
        batchId: res.batchId,
        onDone: (batchId) => {
          if (reviewBeforeSaving && onBatchReady) {
            onBatchReady(batchId ?? res.batchId);
          } else {
            // Review-off: the bulk-review-store still holds the batch — the
            // caller can drive autoApply via the existing apply endpoint.
            // For Phase 3 we open the dialog regardless so the user can
            // still inspect / select all and click Apply.
            if (onBatchReady) onBatchReady(batchId ?? res.batchId);
          }
        },
      });
      toastRef.current?.show({
        severity: 'info',
        summary: tImport('toastAutofillEnqueued'),
        detail: tImport('toastAutofillEnqueuedDetail', { count: res.count }),
        life: 4000,
      });
      reset();
      onClose();
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: tImport('toastAiNotConfigured'),
          detail: tImport('toastAiNotConfiguredDetail'),
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: tImport('toastAutofillFailed'),
          detail: e instanceof Error ? e.message : tImport('unknown'),
          life: 4000,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppDialog
      header={tImport('title')}
      visible={open}
      onHide={() => {
        reset();
        onClose();
      }}
      style={{ width: 640, maxWidth: '95vw' }}
      modal
      dismissableMask
      blockScroll
      className="tm-root tm-modal-panel"
      aria-modal="true"
    >
      <div style={{ padding: '4px 0 6px' }}>
        <StepDots
          total={3}
          current={step - 1}
          labels={[tImport('step1'), tImport('step2'), tImport('step3')]}
        />
      </div>
      {step === 1 && (
        <div style={{ marginTop: 18 }}>
          <p style={{ fontSize: 13, color: 'var(--tm-text-2)', marginTop: 0 }}>
            {tImport('uploadHint')}
          </p>
          <FileUpload
            multiple
            accept="application/json"
            customUpload
            uploadHandler={(e) => setFiles(e.files)}
            onSelect={(e) => setFiles(e.files)}
            chooseLabel={tImport('chooseFiles')}
            mode="advanced"
            maxFileSize={5_000_000}
          />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginTop: 20,
              paddingTop: 14,
              borderTop: '1px solid var(--tm-border)',
            }}
          >
            <Btn variant="ghost" onClick={onClose}>
              {tImport('cancel')}
            </Btn>
            <div style={{ flex: 1 }} />
            <Btn
              variant="primary"
              icon="search"
              onClick={() => void handleAnalyze()}
              disabled={files.length === 0}
              loading={busy}
            >
              {tImport('analyze')}
            </Btn>
          </div>
        </div>
      )}
      {step === 2 && analysis && (
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Section
            title={tImport('sectionNewKeys', { count: analysis.newKeys.length })}
            color="var(--tm-success)"
            bg="var(--tm-success-light)"
            checked={applyNew}
            onCheck={(v) => setApplyNew(v)}
            rows={analysis.newKeys}
            moreLabel={(n) => tImport('moreRows', { count: n })}
          />
          <Section
            title={tImport('sectionModified', { count: analysis.modified.length })}
            color="var(--tm-warning)"
            bg="var(--tm-warning-light)"
            checked={applyModified}
            onCheck={(v) => setApplyModified(v)}
            rows={analysis.modified}
            moreLabel={(n) => tImport('moreRows', { count: n })}
          />
          <Section
            title={tImport('sectionUnchanged', { count: analysis.unchanged })}
            color="var(--tm-text-3)"
            bg="var(--tm-surface-2)"
            checked
            rows={[]}
            disabled
            moreLabel={(n) => tImport('moreRows', { count: n })}
          />
          <MergeSection
            loading={mergeLoading}
            pairs={mergePairs}
            ignored={ignoredPairs}
            mergedIncoming={mergedIncoming}
            onMerge={(p) => {
              setMergedIncoming((s) => {
                const n = new Set(s);
                n.add(p.incoming);
                return n;
              });
            }}
            onIgnore={(p) => {
              setIgnoredPairs((s) => {
                const n = new Set(s);
                n.add(`${p.incoming}|${p.existing}`);
                return n;
              });
            }}
          />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 8,
              paddingTop: 14,
              borderTop: '1px solid var(--tm-border)',
            }}
          >
            <Btn variant="ghost" onClick={() => setStep(1)}>
              {tImport('back')}
            </Btn>
            <div style={{ flex: 1 }} />
            <Btn variant="ghost" onClick={onClose}>
              {tImport('cancel')}
            </Btn>
            <Btn variant="primary" icon="check" onClick={() => void handleApply()} loading={busy}>
              {tImport('apply')}
            </Btn>
          </div>
        </div>
      )}
      {step === 3 && (
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              padding: '13px 15px',
              background: 'var(--tm-ai-tint)',
              borderRadius: 11,
              fontSize: 13,
              color: 'var(--tm-text-2)',
              display: 'flex',
              gap: 11,
              alignItems: 'flex-start',
              lineHeight: 1.5,
            }}
          >
            <Icon
              name="sparkles"
              size={18}
              color="var(--tm-ai)"
              style={{ flexShrink: 0, marginTop: 1 }}
            />
            <div>
              <div style={{ fontWeight: 600, color: 'var(--tm-text)' }}>
                {tImport('autofillTitle')}
              </div>
              <div style={{ fontSize: 12, marginTop: 3 }}>{tImport('autofillDescription')}</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {languages
              .filter((l) => !l.isBase)
              .map((l) => {
                const count = missingPerLang[l.code] ?? 0;
                if (count === 0) return null;
                const on = Boolean(autofillLangs[l.code]);
                return (
                  <label
                    key={l.code}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 11,
                      padding: '11px 13px',
                      border: `1px solid ${on ? 'var(--tm-accent)' : 'var(--tm-border)'}`,
                      borderRadius: 9,
                      cursor: 'pointer',
                      fontSize: 13.5,
                      background: on ? 'var(--tm-accent-tint)' : 'var(--tm-surface)',
                      transition: 'border-color 0.12s, background 0.12s',
                    }}
                  >
                    <Checkbox
                      checked={on}
                      onChange={(e) =>
                        setAutofillLangs((s) => ({ ...s, [l.code]: Boolean(e.checked) }))
                      }
                    />
                    <span style={{ flex: 1, fontWeight: 600 }}>{l.name}</span>
                    <span style={{ color: 'var(--tm-text-3)', fontSize: 12 }}>
                      {tImport('missingCount', { count })}
                    </span>
                  </label>
                );
              })}
          </div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12,
              color: 'var(--tm-text-2)',
              cursor: 'pointer',
            }}
          >
            <Checkbox
              checked={reviewBeforeSaving}
              onChange={(e) => setReviewBeforeSaving(Boolean(e.checked))}
            />
            {tImport('reviewBeforeSaving')}
          </label>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 8,
              paddingTop: 14,
              borderTop: '1px solid var(--tm-border)',
            }}
          >
            <div style={{ flex: 1 }} />
            <Btn
              variant="ghost"
              onClick={() => {
                reset();
                onClose();
              }}
            >
              {tImport('skipStep')}
            </Btn>
            <Btn
              variant="ai"
              icon="sparkles"
              loading={busy}
              onClick={() => void handleAutofillGenerate()}
            >
              {tImport('generateSelected')}
            </Btn>
          </div>
        </div>
      )}
    </AppDialog>
  );
}

// ─── Possible duplicates section (FR-12 smart merge) ────────────────────────

interface MergeSectionProps {
  loading: boolean;
  pairs: AIMergePair[];
  ignored: Set<string>;
  mergedIncoming: Set<string>;
  onMerge: (p: AIMergePair) => void;
  onIgnore: (p: AIMergePair) => void;
}

function MergeSection({
  loading,
  pairs,
  ignored,
  mergedIncoming,
  onMerge,
  onIgnore,
}: MergeSectionProps) {
  const [open, setOpen] = useState(true);
  const tImport = useTranslations('translationManager.modals.import');
  const visible = pairs.filter((p) => !ignored.has(`${p.incoming}|${p.existing}`));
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
          background: 'var(--tm-ai-tint)',
          border: 'none',
          cursor: 'pointer',
          fontFamily: 'var(--tm-font)',
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            color: 'var(--tm-ai)',
            fontWeight: 600,
            fontSize: 13,
          }}
        >
          <Icon name="sparkles" size={13} color="var(--tm-ai)" />
          {tImport('duplicatesHeader')}
          {!loading && (
            <span style={{ color: 'var(--tm-text-3)', fontWeight: 500 }}>({visible.length})</span>
          )}
        </span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={12} color="var(--tm-text-3)" />
      </button>
      {open && (
        <div style={{ padding: 10 }}>
          {loading && (
            <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{tImport('thinking')}</div>
          )}
          {!loading && visible.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{tImport('noDuplicates')}</div>
          )}
          {!loading && visible.length > 0 && (
            <div style={{ maxHeight: 200, overflowY: 'auto' }}>
              {visible.map((p) => {
                const merged = mergedIncoming.has(p.incoming);
                return (
                  <div
                    key={`${p.incoming}|${p.existing}`}
                    style={{
                      padding: '8px 0',
                      borderBottom: '1px solid var(--tm-border-light)',
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0, fontSize: 12 }}>
                      <div style={{ fontFamily: 'var(--tm-mono)', color: 'var(--tm-text)' }}>
                        <span style={{ color: 'var(--tm-success)' }}>{p.incoming}</span>
                        <span style={{ color: 'var(--tm-text-3)', margin: '0 6px' }}>→</span>
                        <span style={{ color: 'var(--tm-text-2)' }}>{p.existing}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginTop: 2 }}>
                        {p.rationale} ({Math.round(p.confidence * 100)}%)
                      </div>
                    </div>
                    {!merged && (
                      <>
                        <button
                          type="button"
                          onClick={() => onMerge(p)}
                          style={{
                            fontSize: 11,
                            padding: '3px 10px',
                            border: 'none',
                            background: 'var(--tm-ai)',
                            color: '#fff',
                            borderRadius: 5,
                            cursor: 'pointer',
                            fontFamily: 'var(--tm-font)',
                            fontWeight: 600,
                          }}
                        >
                          {tImport('merge')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onIgnore(p)}
                          style={{
                            fontSize: 11,
                            padding: '3px 10px',
                            border: '1px solid var(--tm-border)',
                            background: 'var(--tm-surface)',
                            color: 'var(--tm-text-2)',
                            borderRadius: 5,
                            cursor: 'pointer',
                            fontFamily: 'var(--tm-font)',
                            fontWeight: 600,
                          }}
                        >
                          {tImport('ignore')}
                        </button>
                      </>
                    )}
                    {merged && (
                      <span
                        style={{
                          fontSize: 11,
                          color: 'var(--tm-success)',
                          fontWeight: 600,
                          background: 'var(--tm-success-light)',
                          padding: '3px 8px',
                          borderRadius: 4,
                        }}
                      >
                        {tImport('merged')}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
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
  moreLabel: (count: number) => string;
}

function Section({ title, color, bg, checked, onCheck, rows, disabled, moreLabel }: SectionProps) {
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
        <div style={{ maxHeight: 220, overflowY: 'auto' }}>
          {rows.slice(0, 20).map((r, i, arr) => (
            <div
              key={`${r.keyPath}|${r.lang}`}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 11,
                padding: '11px 14px',
                borderBottom: i < arr.length - 1 ? '1px solid var(--tm-border-light)' : 'none',
              }}
            >
              <span
                style={{
                  marginTop: 5,
                  width: 8,
                  height: 8,
                  borderRadius: 99,
                  flexShrink: 0,
                  background: color,
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <code
                    style={{
                      fontFamily: 'var(--tm-mono)',
                      fontSize: 11.5,
                      color: 'var(--tm-text-2)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {r.keyPath}
                  </code>
                  <span
                    style={{
                      fontFamily: 'var(--tm-mono)',
                      fontSize: 10,
                      padding: '1px 5px',
                      borderRadius: 4,
                      background: 'var(--tm-border-light)',
                      color: 'var(--tm-text-2)',
                      flexShrink: 0,
                    }}
                  >
                    {r.lang}
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12.5,
                    flexWrap: 'wrap',
                  }}
                >
                  {r.current !== null && (
                    <span
                      style={{
                        color: 'var(--tm-danger)',
                        textDecoration: 'line-through',
                        opacity: 0.7,
                      }}
                    >
                      {r.current}
                    </span>
                  )}
                  <Icon name="arrowRight" size={12} color="var(--tm-text-3)" />
                  <span style={{ color: 'var(--tm-success)' }}>{r.incoming}</span>
                </div>
              </div>
            </div>
          ))}
          {rows.length > 20 && (
            <div
              style={{
                color: 'var(--tm-text-3)',
                fontSize: 11.5,
                fontStyle: 'italic',
                padding: '9px 14px',
              }}
            >
              {moreLabel(rows.length - 20)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
