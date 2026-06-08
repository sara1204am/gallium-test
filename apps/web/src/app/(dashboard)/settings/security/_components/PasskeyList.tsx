'use client';

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Skeleton } from 'primereact/skeleton';
import { Message } from 'primereact/message';
import { EmptyState } from '@/components/EmptyState';
import type { PasskeyListItem } from '@/lib/api/passkey';
import { SettingsSection } from '../../_components/SettingsSection';
import type { RemoveTarget } from './PasskeyRemoveDialog';

const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function PasskeyList({
  passkeys,
  hasRecoveryCodes,
  webauthn,
  online,
  loading,
  error,
  addBusy,
  onAdd,
  onRemove,
  onRetry,
}: {
  passkeys: PasskeyListItem[];
  hasRecoveryCodes: boolean;
  webauthn: boolean;
  online: boolean;
  loading: boolean;
  error: boolean;
  addBusy: boolean;
  onAdd: () => void;
  onRemove: (target: RemoveTarget) => void;
  onRetry: () => void;
}) {
  const t = useTranslations('dashboardPages.settings.security');

  const addButton = (
    <span
      {...(!webauthn ? { 'data-pr-tooltip': t('noWebauthn') } : {})}
      className="passkey-add"
    >
      <Button
        label={t('addPasskey')}
        icon="pi pi-plus"
        onClick={onAdd}
        loading={addBusy}
        disabled={!webauthn || !online || addBusy}
        size="small"
      />
    </span>
  );

  return (
    <SettingsSection
      id="passkeys"
      title={t('passkeysTitle')}
      description={t('passkeysCaption')}
      action={addButton}
    >
      {loading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width="100%" height="3.5rem" borderRadius="var(--radius)" />
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-col items-start gap-3">
          <Message severity="error" text={t('loadError')} className="w-full justify-start" />
          <Button label={t('retry')} icon="pi pi-refresh" onClick={onRetry} size="small" outlined />
        </div>
      ) : passkeys.length === 0 ? (
        <EmptyState
          icon="pi pi-shield"
          title={t('emptyTitle')}
          description={t('emptyDesc')}
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {passkeys.map((p) => {
            const isNew = Date.now() - new Date(p.createdAt).getTime() < SEVEN_DAYS;
            const isLastMethod = passkeys.length === 1 && !hasRecoveryCodes;
            const label = p.nickname ?? p.idPreview;
            return (
              <li
                key={p.id}
                className="flex items-center gap-3 rounded-[var(--radius)] border border-[var(--color-border)] p-3"
              >
                <i className="pi pi-key text-[var(--color-muted)]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-[var(--color-fg)]">
                      {label}
                    </span>
                    {isNew && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-info)]">
                        <i className="pi pi-star-fill text-[0.7rem]" aria-hidden="true" />
                        {t('newBadge')}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--color-muted)]">
                    {t('created', { date: fmtDate(p.createdAt) })}
                    {p.lastUsedAt ? <> · {t('lastUsed', { date: fmtDate(p.lastUsedAt) })}</> : null}
                    {p.deviceType ? <> · {p.deviceType}</> : null}
                  </div>
                </div>
                <Button
                  label={t('remove')}
                  icon="pi pi-trash"
                  onClick={() => onRemove({ id: p.id, label, isLastMethod })}
                  disabled={!online}
                  severity="danger"
                  text
                  size="small"
                  className="!bg-[color-mix(in_srgb,var(--color-danger)_12%,transparent)] hover:!bg-[color-mix(in_srgb,var(--color-danger)_20%,transparent)]"
                />
              </li>
            );
          })}
        </ul>
      )}
      {!webauthn && !loading && (
        <Message severity="info" text={t('noWebauthn')} className="mt-3 w-full justify-start" />
      )}
    </SettingsSection>
  );
}
