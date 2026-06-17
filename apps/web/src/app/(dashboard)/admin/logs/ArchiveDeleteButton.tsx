'use client';

// Entry point for the "Archive & delete logs by date range" feature. A small
// DANGER-toned pill in the tabs row, rendered ONLY for super_admin. Mirrors the
// AiInsightsButton trigger styling with a red accent.
import { useTranslations } from 'next-intl';
import { useSession } from '@/hooks/useSession';

export function ArchiveDeleteButton({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations('adminLogs.archive');
  const { user } = useSession();

  if (!user?.roles?.includes('super_admin')) return null;

  return (
    <button type="button" style={styles.trigger} onClick={onOpen}>
      <i className="pi pi-trash" style={{ fontSize: 13 }} aria-hidden />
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
    color: 'var(--color-danger, #b91c1c)',
    background: 'var(--color-bg)',
    border: '1px solid var(--color-danger, #b91c1c)',
    borderRadius: 999,
  },
};
