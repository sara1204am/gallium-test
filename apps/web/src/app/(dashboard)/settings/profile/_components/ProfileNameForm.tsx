'use client';

import { useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { ApiError } from '@/lib/api/client';
import { updateProfile, type UserProfile } from '@/lib/api/user';
import { useToast } from '@/context/ToastContext';
import { useConnectivity } from '@/hooks/useConnectivity';
import { SettingsSection } from '../../_components/SettingsSection';
import { DARK_INPUT } from '../../_components/styles';

export function ProfileNameForm({ profile }: { profile: UserProfile }) {
  const t = useTranslations('dashboardPages.settings.profile');
  const toast = useToast();
  const { isOnline: online } = useConnectivity();
  const queryClient = useQueryClient();

  const schema = useMemo(
    () =>
      z.object({
        firstName: z.string().trim().min(1, t('errRequired')).max(100, t('errTooLong100')),
        lastName: z.string().trim().min(1, t('errRequired')).max(100, t('errTooLong100')),
      }),
    [t],
  );
  type Values = z.infer<typeof schema>;

  const defaults = useMemo<Values>(
    () => ({ firstName: profile.firstName ?? '', lastName: profile.lastName ?? '' }),
    [profile.firstName, profile.lastName],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults });

  useEffect(() => reset(defaults), [defaults, reset]);

  async function onSubmit(values: Values) {
    try {
      await updateProfile({ firstName: values.firstName, lastName: values.lastName });
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      reset(values);
      toast.success(t('saved'));
    } catch (e) {
      toast.error(e instanceof ApiError ? t('saveFailed') : t('saveFailed'));
    }
  }

  return (
    <SettingsSection id="name" title={t('sectionName')} description={t('nameDesc')}>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--color-fg)]">
              {t('firstName')} <span className="text-[var(--color-danger)]">*</span>
            </span>
            <InputText
              {...register('firstName')}
              autoComplete="given-name"
              invalid={!!errors.firstName}
              aria-invalid={!!errors.firstName}
              className={DARK_INPUT}
            />
            {errors.firstName && (
              <span role="alert" className="text-xs text-[var(--color-danger)]">
                {errors.firstName.message}
              </span>
            )}
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--color-fg)]">
              {t('lastName')} <span className="text-[var(--color-danger)]">*</span>
            </span>
            <InputText
              {...register('lastName')}
              autoComplete="family-name"
              invalid={!!errors.lastName}
              aria-invalid={!!errors.lastName}
              className={DARK_INPUT}
            />
            {errors.lastName && (
              <span role="alert" className="text-xs text-[var(--color-danger)]">
                {errors.lastName.message}
              </span>
            )}
          </label>
        </div>
        <div className="flex items-center justify-end gap-3">
          {isDirty && (
            <span className="text-xs text-[var(--color-muted)]">{t('unsaved')}</span>
          )}
          <Button
            type="submit"
            label={isSubmitting ? t('saving') : t('saveChanges')}
            loading={isSubmitting}
            disabled={!isDirty || !online || isSubmitting}
            size="small"
          />
        </div>
        {!online && <span className="text-xs text-[var(--color-warning)]">{t('offline')}</span>}
      </form>
    </SettingsSection>
  );
}
