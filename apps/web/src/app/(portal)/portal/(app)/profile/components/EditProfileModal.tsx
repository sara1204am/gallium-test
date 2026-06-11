'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { updateProfileSchema, type UpdateProfileInput } from '@ga10/shared';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { Modal } from '@/components/portal/ui/Modal';
import { Field } from '@/components/portal/ui/Field';
import { Input } from '@/components/portal/ui/Input';
import { Select } from '@/components/portal/ui/Select';
import { Button } from '@/components/portal/ui/Button';
import type { PortalProfile } from '../hooks/usePortalProfile';

interface EditProfileModalProps {
  profile: PortalProfile;
  onClose: () => void;
  onSaved: (profile: PortalProfile) => void;
}

const MARITAL_STATUS = ['single', 'married', 'divorced', 'widowed', 'other'] as const;
const EDUCATION_LEVELS = ['none', 'primary', 'secondary', 'tertiary', 'postgraduate'] as const;

export function EditProfileModal({ profile, onClose, onSaved }: EditProfileModalProps) {
  const t = useTranslations('portal.profile');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      phone: profile.phone ?? '',
      occupation: profile.occupation ?? '',
      maritalStatusCt: profile.maritalStatusCt ?? '',
      educationLevelCt: profile.educationLevelCt ?? '',
    },
  });

  async function onSubmit(data: UpdateProfileInput) {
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
      title={t('personalInfo')}
      onClose={onClose}
      width={480}
      footer={
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="edit-profile-form" loading={isSubmitting}>
            {t('save')}
          </Button>
        </div>
      }
    >
      <form id="edit-profile-form" onSubmit={handleSubmit(onSubmit)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Field
            label="Phone"
            htmlFor="profile-phone"
            error={errors.phone?.message}
          >
            <Input
              id="profile-phone"
              type="tel"
              icon="phone"
              error={!!errors.phone}
              {...register('phone')}
            />
          </Field>

          <Field
            label="Occupation"
            htmlFor="profile-occupation"
            error={errors.occupation?.message}
          >
            <Input
              id="profile-occupation"
              icon="briefcase"
              error={!!errors.occupation}
              {...register('occupation')}
            />
          </Field>

          <Field label="Marital status" htmlFor="profile-marital">
            <Select id="profile-marital" {...register('maritalStatusCt')}>
              <option value="">—</option>
              {MARITAL_STATUS.map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Education level" htmlFor="profile-education">
            <Select id="profile-education" {...register('educationLevelCt')}>
              <option value="">—</option>
              {EDUCATION_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l.charAt(0).toUpperCase() + l.slice(1)}
                </option>
              ))}
            </Select>
          </Field>

          {errors.root && (
            <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errors.root.message}</p>
          )}
        </div>
      </form>
    </Modal>
  );
}
