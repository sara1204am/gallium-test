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

const PHONE_RE = /^[+]?[\d\s().-]{6,}$/;

/** Whole years from a `YYYY-MM-DD` string, or null if invalid / out of range. */
function ageFrom(value: string): number | null {
  if (!value) return null;
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age >= 0 && age < 140 ? age : null;
}

export function ProfileContactForm({ profile }: { profile: UserProfile }) {
  const t = useTranslations('dashboardPages.settings.profile');
  const toast = useToast();
  const { isOnline: online } = useConnectivity();
  const queryClient = useQueryClient();

  const schema = useMemo(
    () =>
      z.object({
        address: z.string().max(255, t('contact.errTooLong')),
        phone: z
          .string()
          .max(150, t('contact.errPhoneLong'))
          .refine((v) => v === '' || PHONE_RE.test(v), t('contact.errPhoneInvalid')),
        birthDate: z
          .string()
          .refine((v) => {
            if (!v) return true;
            const d = new Date(`${v}T00:00:00`);
            return !Number.isNaN(d.getTime()) && d.getFullYear() >= 1900;
          }, t('contact.errDateRange'))
          .refine((v) => !v || new Date(`${v}T00:00:00`) <= new Date(), t('contact.errDateFuture')),
      }),
    [t],
  );
  type Values = z.infer<typeof schema>;

  const defaults = useMemo<Values>(
    () => ({
      address: profile.address ?? '',
      phone: profile.phone ?? '',
      birthDate: profile.birthDate ?? '',
    }),
    [profile.address, profile.phone, profile.birthDate],
  );

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults });

  useEffect(() => reset(defaults), [defaults, reset]);

  const age = ageFrom(watch('birthDate'));

  async function onSubmit(values: Values) {
    try {
      await updateProfile({
        address: values.address || null,
        phone: values.phone || null,
        birthDate: values.birthDate || null,
      });
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      reset(values);
      toast.success(t('contact.saved'));
    } catch {
      toast.error(t('saveFailed'));
    }
  }

  return (
    <SettingsSection id="contact" title={t('contact.title')} description={t('contact.desc')}>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-[var(--color-fg)]">{t('contact.address')}</span>
          <InputText
            {...register('address')}
            placeholder={t('contact.addressPh')}
            autoComplete="street-address"
            invalid={!!errors.address}
            className={DARK_INPUT}
          />
          <span className="text-xs text-[var(--color-muted)]">
            {errors.address ? (
              <span role="alert" className="text-[var(--color-danger)]">
                {errors.address.message}
              </span>
            ) : (
              t('contact.optional')
            )}
          </span>
        </label>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--color-fg)]">{t('contact.phone')}</span>
            <InputText
              {...register('phone')}
              type="tel"
              inputMode="tel"
              placeholder={t('contact.phonePh')}
              autoComplete="tel"
              invalid={!!errors.phone}
              className={DARK_INPUT}
            />
            <span className="text-xs text-[var(--color-muted)]">
              {errors.phone ? (
                <span role="alert" className="text-[var(--color-danger)]">
                  {errors.phone.message}
                </span>
              ) : (
                t('contact.optional')
              )}
            </span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--color-fg)]">{t('contact.birthDate')}</span>
            <InputText
              {...register('birthDate')}
              type="date"
              min="1900-01-01"
              invalid={!!errors.birthDate}
              className={DARK_INPUT}
            />
            <span className="text-xs text-[var(--color-muted)]">
              {errors.birthDate ? (
                <span role="alert" className="text-[var(--color-danger)]">
                  {errors.birthDate.message}
                </span>
              ) : age !== null ? (
                t('contact.age', { n: age })
              ) : (
                t('contact.optional')
              )}
            </span>
          </label>
        </div>
        <div className="flex items-center justify-end gap-3">
          {isDirty && <span className="text-xs text-[var(--color-muted)]">{t('unsaved')}</span>}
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
