'use client';

// Form Engine — Editor History drawer (spec §6.5).
//
// A right-side drawer listing the saved version snapshots (newest first), each
// showing `v{n}` + a CURRENT badge for the live version + the saved datetime +
// an optional label, with a Restore action. Restoring is delegated upward
// (`onRestore`) — the editor performs the restore mutation and re-seeds its
// working copy. An empty state covers forms with no versions yet.

import { useTranslations } from 'next-intl';
import { Sidebar } from 'primereact/sidebar';
import { Button } from 'primereact/button';
import type { FormVersionMeta } from '@/lib/api/form-engine';

export interface HistoryDrawerProps {
  visible: boolean;
  onHide: () => void;
  versions: FormVersionMeta[];
  currentVersion: number;
  loading: boolean;
  restoringVersion: number | null;
  readOnly: boolean;
  onRestore: (version: number) => void;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function HistoryDrawer({
  visible,
  onHide,
  versions,
  currentVersion,
  loading,
  restoringVersion,
  readOnly,
  onRestore,
}: HistoryDrawerProps) {
  const t = useTranslations('formEngine.editor');

  return (
    <Sidebar
      visible={visible}
      onHide={onHide}
      position="right"
      className="fe-ed-drawer"
      style={{ width: 'min(460px, 100vw)' }}
      header={t('history')}
    >
      {/* PrimeReact's Sidebar portals to <body>, so the `.fe-scope`-prefixed
       * editor styles (empty-state spacing, version rows) require this wrapper
       * to match inside the portaled subtree. */}
      <div className="fe-scope fe-ed-versions">
        {loading ? (
          <div className="fe-ed-state">
            <i className="pi pi-spinner pi-spin" aria-hidden />
          </div>
        ) : versions.length === 0 ? (
          <div className="fe-ed-empty">
            <i className="pi pi-history" aria-hidden />
            <span className="fe-ed-empty-text">{t('noVersions')}</span>
          </div>
        ) : (
          versions.map((v) => {
            const isCurrent = v.version === currentVersion;
            return (
              <div className="fe-ed-version" key={v.version}>
                <div className="fe-ed-version-main">
                  <div className="fe-ed-version-head">
                    <span className="fe-ed-version-num">v{v.version}</span>
                    {isCurrent && (
                      <span className="fe-ed-version-current">{t('current')}</span>
                    )}
                  </div>
                  <div className="fe-ed-version-meta">
                    {formatDate(v.createdAt)}
                    {v.label ? ` · ${v.label}` : ''}
                  </div>
                </div>
                <Button
                  type="button"
                  label={t('restore')}
                  size="small"
                  text
                  disabled={readOnly || isCurrent || restoringVersion != null}
                  loading={restoringVersion === v.version}
                  onClick={() => onRestore(v.version)}
                />
              </div>
            );
          })
        )}
      </div>
    </Sidebar>
  );
}
