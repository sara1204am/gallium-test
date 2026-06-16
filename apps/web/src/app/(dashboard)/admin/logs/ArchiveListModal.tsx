'use client';

// Browse the audit trail of past "archive & delete" purges. Each card surfaces
// WHAT was purged (source + range + count), WHY (reason), WHO + WHEN, and a link
// to DOWNLOAD the physical JSON archive. Records come from the
// `log_deletion_archive` registry, so only deletion archives are ever listed.
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { useDeletionArchives, type DeletionArchive } from '@/lib/api/admin-logs';
import { formatDate, formatDateTime } from '@/lib/format/datetime';
import { MODEL_TO_TAB } from './log-sources';

export function ArchiveListModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations('adminLogs.archives');
  const tabs = useTranslations('adminLogs.tabs');
  const { data, isLoading, isError } = useDeletionArchives(true);

  const items = data?.items ?? [];
  const modelLabel = (model: string) => {
    const tab = MODEL_TO_TAB[model];
    return tab && tabs.has(tab) ? tabs(tab) : model;
  };

  return (
    <AppDialog
      visible
      onHide={onClose}
      style={{ width: '40rem' }}
      header={
        <div>
          <div style={{ fontSize: 16, fontWeight: 600 }}>{t('title')}</div>
          <div style={{ marginTop: 2, fontSize: 12.5, fontWeight: 400, color: 'var(--color-muted)' }}>{t('subtitle')}</div>
        </div>
      }
    >
      <div style={styles.scroll}>
        {isLoading ? (
          <p style={styles.muted}>{t('loading')}</p>
        ) : isError ? (
          <p style={styles.error}>{t('error')}</p>
        ) : items.length === 0 ? (
          <div style={styles.empty}>
            <i className="pi pi-inbox" style={{ fontSize: 28, color: 'var(--color-muted)' }} aria-hidden />
            <p style={styles.muted}>{t('empty')}</p>
          </div>
        ) : (
          <div style={styles.list}>
            {items.map((a) => (
              <ArchiveCard key={a.id} archive={a} label={modelLabel(a.model)} t={t} />
            ))}
          </div>
        )}
      </div>
    </AppDialog>
  );
}

function ArchiveCard({
  archive: a,
  label,
  t,
}: {
  archive: DeletionArchive;
  label: string;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <div style={styles.card}>
      <div style={styles.cardHead}>
        <span style={styles.badge}>
          <i className="pi pi-database" style={{ fontSize: 11 }} aria-hidden />
          {label}
        </span>
        <span style={styles.count}>{t('count', { count: a.deletedCount })}</span>
      </div>

      <div style={styles.rangeRow}>
        <i className="pi pi-calendar" style={{ fontSize: 11, color: 'var(--color-muted)' }} aria-hidden />
        <span style={styles.range}>
          {formatDate(a.fromDate)} → {formatDate(a.toDate)}
        </span>
      </div>

      <blockquote style={styles.reason}>{a.reason}</blockquote>

      <div style={styles.metaRow}>
        <span style={styles.actor}>
          <i className="pi pi-user" style={{ fontSize: 11, color: 'var(--color-muted)' }} aria-hidden />
          {a.actor ? (
            <span>
              <b>{a.actor.name}</b>
              {a.actor.email ? <span style={{ color: 'var(--color-muted)' }}> · {a.actor.email}</span> : null}
            </span>
          ) : (
            <span style={{ color: 'var(--color-muted)' }}>—</span>
          )}
        </span>
        <span style={styles.when}>{formatDateTime(a.createdAt)}</span>
      </div>

      <div style={styles.cardFoot}>
        <code style={styles.fileName} title={a.fileName}>{a.fileName}</code>
        <a href={a.downloadUrl} target="_blank" rel="noopener noreferrer" style={styles.download}>
          <i className="pi pi-download" style={{ fontSize: 12 }} aria-hidden />
          {t('download')}
        </a>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  scroll: { maxHeight: '62vh', overflowY: 'auto', margin: '0 -4px', padding: '0 4px' },
  list: { display: 'flex', flexDirection: 'column', gap: 10 },
  muted: { margin: '8px 0', fontSize: 13, color: 'var(--color-muted)' },
  error: { margin: '8px 0', fontSize: 13, color: 'var(--color-danger, #b91c1c)' },
  empty: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '32px 0' },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    padding: '12px 14px',
    borderRadius: 10,
    border: '1px solid var(--color-border)',
    background: 'var(--color-surface-2, #f8fafc)',
  },
  cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '2px 9px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--color-primary)',
    background: 'var(--color-primary-soft, #eff4ff)',
  },
  count: {
    fontSize: 12.5,
    fontWeight: 700,
    color: 'var(--color-danger, #b91c1c)',
    fontVariantNumeric: 'tabular-nums',
  },
  rangeRow: { display: 'flex', alignItems: 'center', gap: 6 },
  range: { fontFamily: 'monospace', fontSize: 12, color: 'var(--color-fg)' },
  reason: {
    margin: 0,
    padding: '6px 10px',
    borderInlineStart: '3px solid var(--color-border)',
    fontSize: 12.5,
    lineHeight: 1.45,
    color: 'var(--color-fg)',
    fontStyle: 'italic',
  },
  metaRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12, flexWrap: 'wrap' },
  actor: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 },
  when: { color: 'var(--color-muted)', fontSize: 11.5, whiteSpace: 'nowrap' },
  cardFoot: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 2,
    paddingTop: 8,
    borderTop: '1px solid var(--color-border)',
  },
  fileName: { fontFamily: 'monospace', fontSize: 11, color: 'var(--color-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  download: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    padding: '5px 11px',
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 500,
    textDecoration: 'none',
    color: 'var(--color-primary)',
    background: 'var(--color-bg)',
    border: '1px solid var(--color-primary)',
    cursor: 'pointer',
  },
};
