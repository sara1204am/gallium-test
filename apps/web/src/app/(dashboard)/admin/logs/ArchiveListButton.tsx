'use client';

// Opens the list of past "archive & delete" purges. Sits next to the
// ArchiveDeleteButton in the tabs row; super_admin only (read-only audit trail).
import { useTranslations } from 'next-intl';
import { useSession } from '@/hooks/useSession';

export function ArchiveListButton({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations('adminLogs.archives');
  const { user } = useSession();

  if (!user?.roles?.includes('super_admin')) return null;

  return (
    <button type="button" style={styles.trigger} onClick={onOpen}>
      <i className="pi pi-history" style={{ fontSize: 13 }} aria-hidden />
      <span>{t('button')}</span>
    </button>
  );
}

const styles: Record<string, React.CSSProperties> = {
  trigger: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    marginBottom: 6,
    padding: '5px 10px',
    fontSize: 12.5,
    cursor: 'pointer',
    color: 'var(--color-fg)',
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 999,
  },
};
