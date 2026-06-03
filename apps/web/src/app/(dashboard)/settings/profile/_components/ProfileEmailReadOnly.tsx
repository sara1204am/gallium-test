'use client';

import { useTranslations } from 'next-intl';
import { Tag } from 'primereact/tag';
import type { UserProfile } from '@/lib/api/user';
import { SettingsSection } from '../../_components/SettingsSection';

export function ProfileEmailReadOnly({ profile }: { profile: UserProfile }) {
  const t = useTranslations('dashboardPages.settings.profile.email');
  return (
    <SettingsSection id="email" title={t('title')} description={t('desc')}>
      <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5">
        <i className="pi pi-envelope text-[var(--color-muted)]" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-sm text-[var(--color-fg)]">
          {profile.email ?? '—'}
        </span>
        {profile.emailVerified ? (
          <Tag value={t('verified')} icon="pi pi-verified" severity="success" />
        ) : (
          <Tag value={t('unverified')} icon="pi pi-exclamation-triangle" severity="warning" />
        )}
      </div>
    </SettingsSection>
  );
}
