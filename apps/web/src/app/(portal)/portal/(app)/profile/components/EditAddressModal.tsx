'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { updateProfileSchema, type UpdateProfileInput } from '@ga10/shared';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { Modal } from '@/components/portal/ui/Modal';
import { Field } from '@/components/portal/ui/Field';
import { Input } from '@/components/portal/ui/Input';
import { Button } from '@/components/portal/ui/Button';
import type { PortalProfile } from '../hooks/usePortalProfile';

interface EditAddressModalProps {
  profile: PortalProfile;
  onClose: () => void;
  onSaved: (profile: PortalProfile) => void;
}

// Address-only slice of updateProfileSchema.
const addressFields = updateProfileSchema.pick({
  addressStreet: true,
  addressCity: true,
  addressState: true,
  addressPostalCode: true,
  addressCountryCt: true,
});

type AddressInput = {
  addressStreet?: string;
  addressCity?: string;
  addressState?: string;
  addressPostalCode?: string;
  addressCountryCt?: string;
};

export function EditAddressModal({ profile, onClose, onSaved }: EditAddressModalProps) {
  const t = useTranslations('portal');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<AddressInput>({
    resolver: zodResolver(addressFields),
    defaultValues: {
      addressStreet: profile.addressStreet ?? '',
      addressCity: profile.addressCity ?? '',
      addressState: profile.addressState ?? '',
      addressPostalCode: profile.addressPostalCode ?? '',
      addressCountryCt: profile.addressCountryCt ?? '',
    },
  });

  async function onSubmit(data: AddressInput) {
    try {
      const res = await portalApi.patch<{ profile: PortalProfile }>('/api/portal/profile', data);
      onSaved(res.profile);
    } catch (err) {
      const code = err instanceof PortalApiError ? err.code : 'generic';
      setError('root', { message: code });
    }
  }

  return (
    <Modal
      title={t('profile.address')}
      onClose={onClose}
      width={480}
      footer={
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('profile.cancel')}
          </Button>
          <Button type="submit" form="edit-address-form" loading={isSubmitting}>
            {t('profile.save')}
          </Button>
        </div>
      }
    >
      <form id="edit-address-form" onSubmit={handleSubmit(onSubmit)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Field
            label={t('onboarding.street')}
            htmlFor="addr-street"
            error={errors.addressStreet?.message}
          >
            <Input
              id="addr-street"
              icon="mapPin"
              error={!!errors.addressStreet}
              {...register('addressStreet')}
            />
          </Field>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field
              label={t('onboarding.city')}
              htmlFor="addr-city"
              error={errors.addressCity?.message}
            >
              <Input
                id="addr-city"
                error={!!errors.addressCity}
                {...register('addressCity')}
              />
            </Field>
            <Field
              label={t('onboarding.postalCode')}
              htmlFor="addr-postal"
              error={errors.addressPostalCode?.message}
            >
              <Input
                id="addr-postal"
                error={!!errors.addressPostalCode}
                {...register('addressPostalCode')}
              />
            </Field>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field
              label={t('onboarding.state')}
              htmlFor="addr-state"
              error={errors.addressState?.message}
            >
              <Input
                id="addr-state"
                error={!!errors.addressState}
                {...register('addressState')}
              />
            </Field>
            <Field
              label={t('onboarding.country')}
              htmlFor="addr-country"
              error={errors.addressCountryCt?.message}
            >
              <Input
                id="addr-country"
                error={!!errors.addressCountryCt}
                {...register('addressCountryCt')}
              />
            </Field>
          </div>

          {errors.root && (
            <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errors.root.message}</p>
          )}
        </div>
      </form>
    </Modal>
  );
}
