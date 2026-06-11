'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { InputText } from 'primereact/inputtext';
import { getVersionDiff, publishVersion, type DiffSummary } from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { Btn, Icon, type IconName } from '../ui';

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
      className="tm-root"
      style={{ width: 640, maxWidth: '95vw' }}
      modal
      dismissableMask
      aria-modal="true"
    >
      <div style={{ position: 'relative' }}>
        {publishing && (
          <div
            role="status"
            aria-live="polite"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              inset: -2,
              zIndex: 30,
              borderRadius: 12,
              cursor: 'wait',
              background: 'color-mix(in srgb, var(--tm-surface) 72%, transparent)',
              backdropFilter: 'blur(3px)',
              WebkitBackdropFilter: 'blur(3px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 16,
                padding: '30px 36px',
                maxWidth: 320,
                textAlign: 'center',
                background: 'var(--tm-surface)',
                border: '1px solid var(--tm-border)',
                borderRadius: 16,
                boxShadow: 'var(--tm-sh-lg)',
              }}
            >
              <span
                className="tm-publish-pulse"
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  background: 'var(--tm-publish-light)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="publish" size={24} color="var(--tm-publish)" />
              </span>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--tm-text)' }}>
                  {t('publishing')}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'var(--tm-text-3)',
                    marginTop: 4,
                    lineHeight: 1.45,
                  }}
                >
                  {t('publishingSub')}
                </div>
              </div>
              <div
                style={{
                  width: 210,
                  height: 6,
                  borderRadius: 99,
                  overflow: 'hidden',
                  background: 'var(--tm-publish-light)',
                }}
              >
                <div className="tm-publish-bar" style={{ width: '100%', height: '100%' }} />
              </div>
            </div>
          </div>
        )}
      {loading && (
        <div role="status" aria-live="polite" style={{ color: 'var(--tm-text-3)', fontSize: 13 }}>
          {tAria('loading')}…
        </div>
      )}
      {!loading && diff && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            <StatCard
              label="New"
              count={diff.newKeys}
              tone="var(--tm-success)"
              bg="var(--tm-success-light)"
              icon="plus"
            />
            <StatCard
              label="Modified"
              count={diff.modifiedKeys}
              tone="var(--tm-warning)"
              bg="var(--tm-warning-light)"
              icon="pencil"
            />
            <StatCard
              label="Deleted"
              count={diff.deletedKeys}
              tone="var(--tm-danger)"
              bg="var(--tm-danger-light)"
              icon="trash"
            />
          </div>

          {diff.samples.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setExpandDiff((e) => !e)}
                style={{
                  border: 'none',
                  background: 'none',
                  color: 'var(--tm-text-2)',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                  fontFamily: 'var(--tm-font)',
                  textAlign: 'left',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  marginBottom: 10,
                }}
              >
                <Icon
                  name="chevronRight"
                  size={15}
                  color="var(--tm-text-2)"
                  style={{
                    transform: expandDiff ? 'rotate(90deg)' : 'none',
                    transition: 'transform 0.15s',
                  }}
                />
                {expandDiff ? 'Hide changes' : 'Review changes'}
              </button>

              {expandDiff && (
                <div
                  style={{
                    maxHeight: 280,
                    overflowY: 'auto',
                    border: '1px solid var(--tm-border)',
                    borderRadius: 10,
                  }}
                >
                  {diff.samples.map((s, i) => (
                    <div
                      key={`${s.keyPath}|${s.lang}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '10px 13px',
                        borderBottom:
                          i < diff.samples.length - 1 ? '1px solid var(--tm-border-light)' : 'none',
                        fontSize: 12.5,
                      }}
                    >
                      <code
                        style={{
                          fontFamily: 'var(--tm-mono)',
                          color: 'var(--tm-text)',
                          flex: '0 0 auto',
                          maxWidth: 200,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {s.keyPath}
                      </code>
                      <span
                        style={{
                          fontFamily: 'var(--tm-mono)',
                          fontSize: 10.5,
                          padding: '1px 6px',
                          borderRadius: 5,
                          background: 'var(--tm-border-light)',
                          color: 'var(--tm-text-2)',
                          flexShrink: 0,
                        }}
                      >
                        {s.lang}
                      </span>
                      <div
                        style={{
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                        }}
                      >
                        {s.before !== null && (
                          <span
                            style={{
                              color: 'var(--tm-danger)',
                              textDecoration: 'line-through',
                              opacity: 0.7,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {s.before}
                          </span>
                        )}
                        <Icon name="arrowRight" size={12} color="var(--tm-text-3)" />
                        <span
                          style={{
                            color: 'var(--tm-success)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {s.after}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="publish-label-input"
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--tm-text-2)',
                display: 'block',
                marginBottom: 6,
              }}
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
              padding: '12px 14px',
              background: 'var(--tm-warning-light)',
              border: '1px solid color-mix(in srgb, var(--tm-warning) 35%, transparent)',
              borderRadius: 10,
              fontSize: 12.5,
              color: 'var(--tm-text-2)',
              lineHeight: 1.5,
              display: 'flex',
              gap: 9,
              alignItems: 'flex-start',
            }}
          >
            <Icon
              name="alertTriangle"
              size={15}
              color="var(--tm-warning)"
              style={{ flexShrink: 0, marginTop: 1 }}
            />
            <span>
              Publishing promotes every DRAFT to PUBLISHED and rewrites{' '}
              <code style={{ fontFamily: 'var(--tm-mono)' }}>messages/*.json</code> via the worker.
              This action cannot be undone (you can restore the previous version, but the new one
              will exist in the history).
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              paddingTop: 14,
              borderTop: '1px solid var(--tm-border)',
            }}
          >
            <Btn variant="ghost" onClick={onClose} disabled={publishing}>
              {t('cancel')}
            </Btn>
            <div style={{ flex: 1 }} />
            <Btn
              variant="publish"
              icon="publish"
              onClick={() => void handlePublish()}
              loading={publishing}
            >
              {publishing ? t('publishing') : t('publish')}
            </Btn>
          </div>
        </div>
      )}
      </div>
    </AppDialog>
  );
}

function StatCard({
  label,
  count,
  tone,
  bg,
  icon,
}: {
  label: string;
  count: number;
  tone: string;
  bg: string;
  icon: IconName;
}) {
  return (
    <div
      style={{
        background: bg,
        borderRadius: 12,
        padding: 15,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: tone }}>
        <Icon name={icon} size={15} color={tone} />
        <span style={{ fontSize: 12, fontWeight: 600 }}>{label}</span>
      </div>
      <div style={{ fontSize: 28, fontWeight: 700, color: tone, lineHeight: 1.1 }}>{count}</div>
    </div>
  );
}
