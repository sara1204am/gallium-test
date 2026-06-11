'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Password } from 'primereact/password';
import { Button } from 'primereact/button';
import { Message } from 'primereact/message';
import { ApiError } from '@/lib/api/client';
import { deletePasskey } from '@/lib/api/passkey';

export interface RemoveTarget {
  id: string;
  label: string;
  /** True when this is the only passkey and the user has no recovery codes. */
  isLastMethod: boolean;
}

export function PasskeyRemoveDialog({
  target,
  onClose,
  onDeleted,
}: {
  target: RemoveTarget | null;
  onClose: () => void;
  onDeleted: (label: string) => void;
}) {
  const t = useTranslations('dashboardPages.settings.security');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset transient state whenever a new target opens the dialog.
  useEffect(() => {
    setPassword('');
    setError(null);
    setBusy(false);
  }, [target]);

  async function onConfirm() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await deletePasskey(target.id, password);
      onDeleted(target.label);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      setError(code === 'wrong_current_password' ? t('wrongPassword') : t('removeFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppDialog
      header={t('removeTitle')}
      visible={!!target}
      onHide={onClose}
      modal
      dismissableMask={!busy}
      style={{ width: 'min(440px, 95vw)' }}
      pt={{
        header: {
          className: 'dark:!bg-[var(--color-bg)] dark:!text-[var(--color-fg)] dark:!border-[var(--color-border)]',
        },
        content: { className: 'dark:!bg-[var(--color-bg)] dark:!text-[var(--color-fg)]' },
        footer: {
          className: 'dark:!bg-[var(--color-bg)] dark:!border-[var(--color-border)]',
        },
      }}
      footer={
        <div className="flex justify-end gap-2">
          <Button label={t('cancel')} onClick={onClose} disabled={busy} text size="small" />
          <Button
            label={t('remove')}
            icon="pi pi-trash"
            onClick={onConfirm}
            loading={busy}
            disabled={busy || password.length === 0}
            severity="danger"
            size="small"
          />
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm text-[var(--color-fg)]">{t('removeBody')}</p>
        {target?.isLastMethod && (
          <Message severity="error" text={t('lastWarn')} className="w-full justify-start" />
        )}
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-[var(--color-fg)]">{t('removePasswordLabel')}</span>
          <Password
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            toggleMask
            feedback={false}
            autoComplete="current-password"
            placeholder={t('removePasswordPlaceholder')}
            inputClassName="w-full dark:!bg-[var(--color-bg)] dark:!text-[var(--color-fg)] dark:!border-[var(--color-border)]"
            className="w-full"
            invalid={!!error}
          />
        </label>
        {error && (
          <span role="alert" className="text-xs text-[var(--color-danger)]">
            {error}
          </span>
        )}
      </div>
    </AppDialog>
  );
}
