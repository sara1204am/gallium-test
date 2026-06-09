'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { InputText } from 'primereact/inputtext';
import { BlockUI } from 'primereact/blockui';
import { getVersionDiff, publishVersion, type DiffSummary } from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { Btn } from '../ui';

export interface PublishDialogProps {
  open: boolean;
  onClose: () => void;
  onPublished: () => void;
}

export function PublishDialog({ open, onClose, onPublished }: PublishDialogProps) {
  const toastRef = useTranslationsToast();
  const [diff, setDiff] = useState<DiffSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [label, setLabel] = useState('');
  const [expandDiff, setExpandDiff] = useState(false);
  const t = useTranslations('translationManager.modals.publish');
  const tToasts = useTranslations('translationManager.toasts');
  const tErrors = useTranslations('translationManager.errors');
  const tAria = useTranslations('translationManager.shell.aria');

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    void getVersionDiff()
      .then((d) => setDiff(d))
      .finally(() => setLoading(false));
  }, [open]);

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const res = await publishVersion({ label: label || null });
      toastRef.current?.show({
        severity: 'success',
        summary: tToasts('published'),
        detail: `v${res.versionNumber}`,
        life: 4000,
      });
      onPublished();
      onClose();
      setLabel('');
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: tErrors('publishFailed'),
        detail: e instanceof Error ? e.message : tErrors('unknown'),
        life: 4000,
      });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <AppDialog
      header={t('title')}
      visible={open}
      onHide={onClose}
      style={{ width: 640, maxWidth: '95vw' }}
      modal
      dismissableMask
      aria-modal="true"
    >
      <BlockUI blocked={publishing} fullScreen>

      </BlockUI>
      {loading && (
        <div role="status" aria-live="polite" style={{ color: 'var(--tm-text-3)', fontSize: 13 }}>
          {tAria('loading')}…
        </div>
      )}
      {!loading && diff && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <StatCard label="New" count={diff.newKeys} color="#16a34a" bg="#f0fdf4" />
            <StatCard label="Modified" count={diff.modifiedKeys} color="#b45309" bg="#fffbeb" />
            <StatCard label="Deleted" count={diff.deletedKeys} color="#dc2626" bg="#fef2f2" />
          </div>

          <button
            type="button"
            onClick={() => setExpandDiff((e) => !e)}
            style={{
              border: 'none',
              background: 'none',
              color: 'var(--tm-accent)',
              cursor: 'pointer',
              fontSize: 12,
              fontFamily: 'var(--tm-font)',
              textAlign: 'left',
              padding: 0,
            }}
          >
            {expandDiff ? 'Hide changes' : 'Review changes'} ▾
          </button>

          {expandDiff && diff.samples.length > 0 && (
            <div
              style={{
                maxHeight: 280,
                overflowY: 'auto',
                border: '1px solid var(--tm-border)',
                borderRadius: 6,
                padding: '8px 12px',
                fontSize: 12,
              }}
            >
              {diff.samples.map((s) => (
                <div key={`${s.keyPath}|${s.lang}`} style={{ padding: '4px 0', borderBottom: '1px solid var(--tm-border-light)' }}>
                  <code style={{ fontFamily: 'var(--tm-mono)', color: 'var(--tm-text-2)' }}>{s.keyPath}</code>
                  <span style={{ color: 'var(--tm-text-3)', marginLeft: 6 }}>[{s.lang}]</span>
                  {s.before !== null && <span style={{ textDecoration: 'line-through', color: '#dc2626', marginLeft: 6 }}>{s.before}</span>}
                  <span style={{ color: '#16a34a', marginLeft: 6 }}>→ {s.after}</span>
                </div>
              ))}
            </div>
          )}

          <div>
            <label
              htmlFor="publish-label-input"
              style={{ fontSize: 12, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}
            >
              {t('labelInput')}
            </label>
            <InputText
              id="publish-label-input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={t('labelPlaceholder')}
              style={{ width: '100%' }}
            />
          </div>

          <div
            style={{
              padding: 10,
              background: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: 6,
              fontSize: 12,
              color: '#92400e',
            }}
          >
            Publishing promotes every DRAFT to PUBLISHED and rewrites <code>messages/*.json</code> via the worker. This action cannot be undone (you can restore the previous version, but the new one will exist in the history).
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Btn variant="ghost" onClick={onClose} disabled={publishing}>
              {t('cancel')}
            </Btn>
            <Btn variant="publish" icon="publish" onClick={() => void handlePublish()} loading={publishing}>
              {publishing ? t('publishing') : t('publish')}
            </Btn>
          </div>
        </div>
      )}
    </AppDialog>
  );
}

function StatCard({ label, count, color, bg }: { label: string; count: number; color: string; bg: string }) {
  return (
    <div
      style={{
        background: bg,
        border: `1px solid ${color}30`,
        borderRadius: 8,
        padding: 12,
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 22, fontWeight: 700, color }}>{count}</div>
      <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginTop: 4 }}>{label}</div>
    </div>
  );
}
