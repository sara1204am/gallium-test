'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { OverlayPanel } from 'primereact/overlaypanel';
import {
  AIConfigurationError,
  aiGenerateBatch,
  bulkDeleteKeys,
  downloadExport,
  type ApiKey,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { useAIJobsStore } from '../../_hooks/useAIJobsStore';
import { Icon } from '../ui';
import { ConfirmDialog } from '../modals/ConfirmDialog';

export interface MultiSelectToolbarProps {
  selected: ApiKey[];
  onClear: () => void;
  onRefresh: () => void;
  /** Active languages, used to populate the "Generate with AI" dropdown. */
  languages: Array<{ code: string; name: string }>;
  /** Called when a batch is enqueued — opens the bulk-review dialog on completion. */
  onBatchReady?: (batchId: string) => void;
}

export function MultiSelectToolbar({
  selected,
  onClear,
  onRefresh,
  languages,
  onBatchReady,
}: MultiSelectToolbarProps) {
  const toastRef = useTranslationsToast();
  const startJob = useAIJobsStore((s) => s.start);
  const overlayRef = useRef<OverlayPanel>(null);
  const [generating, setGenerating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const t = useTranslations('translationManager.multiSelect');
  const tToasts = useTranslations('translationManager.toasts');
  const tErrors = useTranslations('translationManager.errors');
  const tAria = useTranslations('translationManager.shell.aria');
  const tTable = useTranslations('translationManager.table');

  if (selected.length === 0) return null;

  const showSuccess = (msg: string) =>
    toastRef.current?.show({
      severity: 'success',
      summary: tToasts('saved'),
      detail: msg,
      life: 3000,
    });
  const showError = (msg: string) =>
    toastRef.current?.show({
      severity: 'error',
      summary: tErrors('unknown'),
      detail: msg,
      life: 4000,
    });

  const onGenerateLang = async (lang: string) => {
    setGenerating(true);
    overlayRef.current?.hide();
    try {
      const res = await aiGenerateBatch({
        keyIds: selected.map((k) => k.id),
        targetLangs: [lang],
      });
      startJob({
        jobId: res.jobId,
        kind: 'generate-translations',
        label: `Generating ${res.count} translations`,
        progress: 0,
        state: 'waiting',
        batchId: res.batchId,
        onDone: (batchId) => {
          if (batchId && onBatchReady) onBatchReady(batchId);
          if (!batchId && onBatchReady) onBatchReady(res.batchId);
        },
      });
      toastRef.current?.show({
        severity: 'info',
        summary: tToasts('aiJobStarted'),
        detail: tTable('selected', { count: res.count }),
        life: 3500,
      });
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: tErrors('aiUnavailable'),
          detail: tErrors('aiUnavailable'),
          life: 4000,
        });
      } else {
        showError(e instanceof Error ? e.message : tErrors('unknown'));
      }
    } finally {
      setGenerating(false);
    }
  };

  const doDelete = async () => {
    setDeleting(true);
    try {
      const res = await bulkDeleteKeys(selected.map((k) => k.id));
      showSuccess(tToasts('imported', { count: res.deleted }));
      setConfirmOpen(false);
      onClear();
      onRefresh();
    } catch (e) {
      showError(e instanceof Error ? e.message : tErrors('deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const onExportSelected = async () => {
    try {
      const { blob, filename } = await downloadExport({ status: 'draft', format: 'zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      showError(e instanceof Error ? e.message : tErrors('exportFailed'));
    }
  };

  return (
    <>
      <div
        role="toolbar"
        aria-label={t('selectedLabel', { count: selected.length })}
        className="tm-anim-fade"
        style={{
          position: 'fixed',
          bottom: 26,
          left: '50%',
          transform: 'translateX(-50%)',
          background: '#1f2738',
          color: '#fff',
          borderRadius: 13,
          padding: '11px 14px 11px 18px',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          boxShadow: 'var(--tm-sh-lg)',
          zIndex: 1500,
          fontFamily: 'var(--tm-font)',
        }}
      >
        <span style={{ fontSize: 13.5, fontWeight: 600, color: '#fff' }}>
          {t('selectedLabel', { count: selected.length })}
        </span>
        <div
          style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.16)' }}
          aria-hidden="true"
        />
        <button
          type="button"
          className="tm-reset-btn"
          onClick={(e) => overlayRef.current?.toggle(e)}
          disabled={generating}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            color: '#d9c8fb',
            padding: '6px 10px',
            borderRadius: 8,
            cursor: generating ? 'wait' : 'pointer',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <Icon name="sparkles" size={16} color="currentColor" /> {t('generateWithAI')}
          <Icon name="chevronDown" size={12} color="currentColor" />
        </button>
        <OverlayPanel ref={overlayRef} style={{ width: 220 }} dismissable>
          <div style={{ fontFamily: 'var(--tm-font)' }}>
            <div
              style={{
                padding: '4px 6px 8px',
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                color: 'var(--tm-text-3)',
              }}
            >
              {t('targetLanguage')}
            </div>
            {languages.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => void onGenerateLang(l.code)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 10px',
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  fontSize: 13,
                  color: 'var(--tm-text)',
                  borderRadius: 4,
                }}
              >
                {l.name} <span style={{ color: 'var(--tm-text-3)' }}>· {l.code}</span>
              </button>
            ))}
            {languages.length === 0 && (
              <div style={{ fontSize: 12, color: 'var(--tm-text-3)', padding: 8 }}>
                {t('noActiveLanguages')}
              </div>
            )}
          </div>
        </OverlayPanel>
        <button
          type="button"
          className="tm-reset-btn"
          onClick={onExportSelected}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            color: 'rgba(255,255,255,0.85)',
            padding: '6px 10px',
            borderRadius: 8,
            cursor: 'pointer',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <Icon name="download" size={16} color="currentColor" /> {t('exportSelected')}
        </button>
        <button
          type="button"
          className="tm-reset-btn"
          onClick={() => setConfirmOpen(true)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            color: '#f7a7a3',
            padding: '6px 10px',
            borderRadius: 8,
            cursor: 'pointer',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <Icon name="trash" size={16} color="currentColor" /> {t('deleteBulk')}
        </button>
        <button
          type="button"
          className="tm-reset-btn"
          onClick={onClear}
          aria-label={tTable('clearSelection')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 6,
            cursor: 'pointer',
            color: 'rgba(255,255,255,0.6)',
          }}
        >
          <Icon name="x" size={17} color="currentColor" />
        </button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        title={t('deleteBulk')}
        body={t('deleteBulkConfirm', { count: selected.length })}
        confirmLabel={t('deleteBulk')}
        cancelLabel={t('cancel')}
        variant="danger"
        busy={deleting}
        onConfirm={() => void doDelete()}
        onClose={() => setConfirmOpen(false)}
      />
    </>
  );
}
