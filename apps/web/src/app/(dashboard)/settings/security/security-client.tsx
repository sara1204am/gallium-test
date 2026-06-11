'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Tooltip } from 'primereact/tooltip';
import { ConfirmDialog } from 'primereact/confirmdialog';
import { ApiError } from '@/lib/api/client';
import { enrollPasskey, getPasskeys } from '@/lib/api/passkey';
import { useToast } from '@/context/ToastContext';
import { useConnectivity } from '@/hooks/useConnectivity';
import { PasskeyList } from './_components/PasskeyList';
import { RecoveryCodesSection } from './_components/RecoveryCodesSection';
import { PasskeyRemoveDialog, type RemoveTarget } from './_components/PasskeyRemoveDialog';

export function SecurityClient() {
  const t = useTranslations('dashboardPages.settings.security');
  const toast = useToast();
  const { isOnline: online } = useConnectivity();

  const query = useQuery({ queryKey: ['passkeys'], queryFn: getPasskeys });
  const [webauthn, setWebauthn] = useState(true);
  const [addBusy, setAddBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<RemoveTarget | null>(null);

  useEffect(() => {
    setWebauthn(typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function');
  }, []);

  async function onAdd() {
    setAddBusy(true);
    try {
      await enrollPasskey();
      await query.refetch();
      toast.success(t('added'));
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') {
        toast.error(t('enrollCancelled'));
      } else if (e instanceof ApiError && e.code === 'challenge_expired') {
        toast.error(t('challengeExpired'));
      } else {
        toast.error(t('enrollFailed', { code: e instanceof ApiError ? e.code : 'unknown' }));
      }
    } finally {
      setAddBusy(false);
    }
  }

  async function onDeleted(label: string) {
    setRemoveTarget(null);
    await query.refetch();
    toast.success(t('removed'), label);
  }

  const data = query.data;

  return (
    <>
      <ConfirmDialog group="settings-confirm" pt={{ root: { className: "g-confirm" } }} />
      <Tooltip target=".passkey-add" />
      <div className="flex flex-col gap-6">
        <PasskeyList
          passkeys={data?.passkeys ?? []}
          hasRecoveryCodes={data?.hasRecoveryCodes ?? false}
          webauthn={webauthn}
          online={online}
          loading={query.isPending}
          error={query.isError}
          addBusy={addBusy}
          onAdd={onAdd}
          onRemove={setRemoveTarget}
          onRetry={() => query.refetch()}
        />
        <RecoveryCodesSection
          hasExisting={data?.hasRecoveryCodes ?? false}
          onGenerated={() => query.refetch()}
        />
      </div>
      <PasskeyRemoveDialog
        target={removeTarget}
        onClose={() => setRemoveTarget(null)}
        onDeleted={onDeleted}
      />
    </>
  );
}
