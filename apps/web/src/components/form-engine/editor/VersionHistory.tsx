'use client';

// Form Engine editor — version-history panel.
//
// FE-5 (editor canvas). Lists workbench-form version snapshots. Each row
// can be previewed (loads into the read-only canvas) or restored as a new
// version. Behavioural spec: fe-form-editor.js (`versions` / viewVersion /
// restoreVersion).

import { useFormatter, useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { ProgressSpinner } from 'primereact/progressspinner';
import type { FormEngineFormVersion } from '@ga10/shared';

interface VersionHistoryProps {
  versions: FormEngineFormVersion[] | undefined;
  loading: boolean;
  currentVersion: number;
  /** The version currently previewed in the canvas, or `null` when editing. */
  previewingVersion: number | null;
  onPreview: (version: FormEngineFormVersion) => void;
  onBackToLatest: () => void;
  onRestore: (version: FormEngineFormVersion) => void;
  restoring: boolean;
}

/** The right-panel version-history list. */
export function VersionHistory({
  versions,
  loading,
  currentVersion,
  previewingVersion,
  onPreview,
  onBackToLatest,
  onRestore,
  restoring,
}: VersionHistoryProps) {
  const t = useTranslations('formEngine.editor');
  const format = useFormatter();

  return (
    <section style={styles.root} aria-label={t('history')}>
      <header style={styles.header}>
        <h3 style={styles.heading}>{t('history')}</h3>
        {previewingVersion !== null && (
          <Button
            type="button"
            label={t('backToLatest')}
            icon="pi pi-arrow-left"
            size="small"
            text
            onClick={onBackToLatest}
          />
        )}
      </header>

      {loading ? (
        <div style={styles.loading}>
          <ProgressSpinner style={{ width: 28, height: 28 }} strokeWidth="4" />
        </div>
      ) : !versions || versions.length === 0 ? (
        <p style={styles.empty}>{t('noVersions')}</p>
      ) : (
        <ul style={styles.list}>
          {versions.map((v) => {
            const isCurrent = v.version === currentVersion;
            const isPreviewing = v.version === previewingVersion;
            return (
              <li
                key={v.id}
                style={{
                  ...styles.item,
                  ...(isPreviewing ? styles.itemActive : {}),
                }}
              >
                <div style={styles.itemMain}>
                  <span style={styles.versionTag}>
                    v{v.version}
                    {isCurrent && (
                      <span style={styles.currentBadge}>{t('current')}</span>
                    )}
                  </span>
                  <span style={styles.meta}>
                    {format.dateTime(new Date(v.savedAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                  {v.notes && <span style={styles.notes}>{v.notes}</span>}
                </div>
                <div style={styles.itemActions}>
                  <Button
                    type="button"
                    label={t('preview')}
                    size="small"
                    text
                    disabled={isPreviewing}
                    onClick={() => onPreview(v)}
                  />
                  <Button
                    type="button"
                    label={t('restore')}
                    size="small"
                    text
                    disabled={isCurrent || restoring}
                    onClick={() => onRestore(v)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 10,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  heading: {
    margin: 0,
    fontSize: 11,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  loading: { display: 'flex', justifyContent: 'center', padding: 16 },
  empty: { fontSize: 12, color: 'var(--color-muted)', margin: 0 },
  list: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  item: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    padding: 8,
    border: '1px solid var(--color-border)',
    borderRadius: 4,
  },
  itemActive: { borderColor: 'var(--color-primary)' },
  itemMain: { display: 'flex', flexDirection: 'column', gap: 2 },
  versionTag: {
    fontSize: 13,
    fontWeight: 600,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  currentBadge: {
    fontSize: 10,
    fontWeight: 500,
    textTransform: 'uppercase',
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    padding: '1px 6px',
    borderRadius: 999,
  },
  meta: { fontSize: 11, color: 'var(--color-muted)' },
  notes: { fontSize: 12, color: 'var(--color-fg)' },
  itemActions: { display: 'flex', gap: 4 },
};
