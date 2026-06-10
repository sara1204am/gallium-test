'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { portalChangePasswordSchema, type PortalChangePasswordInput } from '@ga10/shared';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { Modal } from '@/components/portal/ui/Modal';
import { Field } from '@/components/portal/ui/Field';
import { Button } from '@/components/portal/ui/Button';
import { PasswordInput } from '@/components/portal/ui/PasswordInput';

interface ChangePasswordModalProps {
  onClose: () => void;
  onChanged: () => void;
}

export function ChangePasswordModal({ onClose, onChanged }: ChangePasswordModalProps) {
  const t = useTranslations('portal.security');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<PortalChangePasswordInput>({
    resolver: zodResolver(portalChangePasswordSchema),
  });

  async function onSubmit(data: PortalChangePasswordInput) {
    try {
      await portalApi.post('/api/portal/change-password', {
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
        confirmPassword: data.confirmPassword,
      });
      onChanged();
    } catch (err) {
      if (err instanceof PortalApiError) {
        if (err.status === 401 || err.code === 'invalid_credentials') {
          setError('currentPassword', { message: 'Current password is incorrect.' });
          return;
        }
        setError('root', { message: err.code });
        return;
      }
      setError('root', { message: 'generic' });
    }
  }

  return (
    <Modal
      title={t('changePassword')}
      onClose={onClose}
      width={440}
      footer={
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="change-password-form" loading={isSubmitting}>
            {t('changePassword')}
          </Button>
        </div>
      }
    >
      <form id="change-password-form" onSubmit={handleSubmit(onSubmit)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Field
            label={t('currentPassword')}
            htmlFor="current-password"
            error={errors.currentPassword?.message}
          >
            <PasswordInput
              id="current-password"
              autoComplete="current-password"
              error={!!errors.currentPassword}
              {...register('currentPassword')}
            />
          </Field>

          <Field
            label={t('newPassword')}
            htmlFor="new-password"
            error={errors.newPassword?.message}
          >
            <PasswordInput
              id="new-password"
              autoComplete="new-password"
              error={!!errors.newPassword}
              {...register('newPassword')}
            />
          </Field>

          <Field
            label={t('confirmPassword')}
            htmlFor="confirm-password"
            error={errors.confirmPassword?.message}
          >
            <PasswordInput
              id="confirm-password"
              autoComplete="new-password"
              error={!!errors.confirmPassword}
              {...register('confirmPassword')}
            />
          </Field>

          {errors.root && (
            <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errors.root.message}</p>
          )}
        </div>
      </form>
    </Modal>
  );
}
