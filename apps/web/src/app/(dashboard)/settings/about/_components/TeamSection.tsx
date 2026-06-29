import { getTranslations } from 'next-intl/server';

import { TEAM, TEAM_GROUP_ORDER, type TeamGroup } from '../team';
import { TeamMemberCard } from './TeamMemberCard';

const GROUP_PILL: Record<TeamGroup, string> = {
  core: 'bg-[var(--g-primary-soft)] text-[var(--g-primary)]',
  dev: 'bg-[var(--g-type-message-bg)] text-[var(--g-type-message)]',
  qa: 'bg-[var(--g-success-bg)] text-[var(--g-success)]',
};

export async function TeamSection() {
  const t = await getTranslations('dashboardPages.settings.about');

  return (
    <section className="rounded-[var(--g-radius-lg)] border border-[var(--g-border)] bg-[var(--g-surface)] p-5">
      <header className="flex items-center gap-2">
        <i className="pi pi-users text-[var(--g-text-2)]" aria-hidden="true" />
        <h2 className="font-semibold text-[var(--g-text)]">{t('team.title')}</h2>
        <span className="text-sm text-[var(--g-muted)]">{t('team.subtitle')}</span>
      </header>

      <div className="mt-5 space-y-6">
        {TEAM_GROUP_ORDER.map((group) => {
          const members = TEAM.filter((m) => m.group === group);
          if (members.length === 0) return null;

          return (
            <div key={group}>
              <div className="mb-3 flex items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-[var(--g-radius-lg)] px-2.5 py-1 text-xs font-semibold ${GROUP_PILL[group]}`}
                >
                  {t(`team.groups.${group}`)}
                </span>
                <span className="text-xs text-[var(--g-muted)]">{members.length}</span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {members.map((m) => (
                  <TeamMemberCard member={m} key={m.name} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
