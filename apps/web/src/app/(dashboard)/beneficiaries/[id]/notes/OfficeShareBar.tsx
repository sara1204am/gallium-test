import { useTranslations } from 'next-intl';

interface OfficeShareBarProps {
  officeName: string | null;
  compact?: boolean;
}

// "Shared with the {office} team" indicator. The full avatar stack of office
// members needs a users-by-office endpoint; v1 shows the office name + a group
// glyph (documented follow-up: render the team avatar stack).
export function OfficeShareBar({ officeName, compact }: OfficeShareBarProps) {
  const t = useTranslations('beneficiaries.notes');
  const office = officeName ?? t('yourOffice');
  return (
    <div
      className={`flex items-center gap-3 rounded-lg border border-[var(--color-border)] ${
        compact ? 'mt-2.5 bg-[var(--color-surface-2,#f8fafc)] p-2.5' : 'mb-4 bg-[var(--color-surface,#fff)] p-3'
      }`}
    >
      <i className="pi pi-users text-[var(--color-primary)]" aria-hidden />
      <div className="min-w-0">
        <div className={`${compact ? 'text-xs' : 'text-[13.5px]'} text-[var(--color-fg-2,#334155)]`}>
          {t.rich('sharedWith', { office, b: (c) => <b className="font-bold text-[var(--color-fg)]">{c}</b> })}
        </div>
        {!compact && <div className="text-xs text-[var(--color-muted)]">{t('sharedSub')}</div>}
      </div>
    </div>
  );
}
