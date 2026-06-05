'use client';

// PUSH-005 — <PushOptInCard />.
//
// Opt-in/out control for browser Web Push, wired to usePushSubscription. The
// button drives the permission + subscribe flow; status text reflects the
// resulting state. Mutations are online-only (matches the settings module
// convention) — the enable button disables while offline.
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Message } from 'primereact/message';
import { SettingsSection } from '../_components/SettingsSection';
import { usePushSubscription } from '@/hooks/usePushSubscription';
import { useConnectivity } from '@/hooks/useConnectivity';

export function PushOptInCard() {
  const t = useTranslations('dashboardPages.settings.pushNotifications');
  const { status, ready, optIn, optOut } = usePushSubscription();
  const { isOnline } = useConnectivity();

  const statusText: string =
    status === 'subscribed'
      ? t('statusSubscribed')
      : status === 'denied'
        ? t('statusDenied')
        : status === 'unsupported'
          ? t('statusUnsupported')
          : status === 'error'
            ? t('statusError')
            : t('statusIdle');

  const messageSeverity =
    status === 'subscribed' ? 'success' : status === 'error' || status === 'denied' ? 'warn' : 'info';

  const canEnable =
    ready && isOnline && status !== 'subscribed' && status !== 'unsupported' && status !== 'denied';

  return (
    <SettingsSection
      id="push-notifications"
      title={t('sectionTitle')}
      description={t('sectionDescription')}
    >
      <div className="flex flex-col gap-4">
        <Message severity={messageSeverity} text={statusText} />
        <div className="flex flex-wrap gap-2">
          {status === 'subscribed' ? (
            <Button
              type="button"
              severity="secondary"
              outlined
              icon="pi pi-bell-slash"
              label={t('disable')}
              onClick={() => void optOut()}
            />
          ) : (
            <Button
              type="button"
              icon="pi pi-bell"
              label={status === 'subscribing' ? t('enabling') : t('enable')}
              loading={status === 'subscribing'}
              disabled={!canEnable}
              onClick={() => void optIn()}
            />
          )}
        </div>
      </div>
    </SettingsSection>
  );
}
