'use client';

import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import { Password } from 'primereact/password';
import { Button } from 'primereact/button';
import { PASSWORD_REGEX_NUMBER, PASSWORD_REGEX_SYMBOL } from '@ga10/shared';
import { ApiError } from '@/lib/api/client';
import { changePassword } from '@/lib/api/user';
import { useToast } from '@/context/ToastContext';
import { useConnectivity } from '@/hooks/useConnectivity';
import { SettingsSection } from '../../_components/SettingsSection';
import { DARK_INPUT } from '../../_components/styles';
import { PasswordChecklist } from './PasswordChecklist';

export function ProfilePasswordForm() {
  const t = useTranslations('dashboardPages.settings.profile');
  const tpw = useTranslations('dashboardPages.settings.profile.pw');
  const toast = useToast();
  const { isOnline: online } = useConnectivity();

  const schema = useMemo(
    () =>
      z
        .object({
          currentPassword: z.string().min(1, t('errRequired')),
          newPassword: z
            .string()
            .min(12, tpw('atLeast12'))
            .max(255)
            .regex(PASSWORD_REGEX_NUMBER, tpw('needsNumber'))
            .regex(PASSWORD_REGEX_SYMBOL, tpw('needsSymbol')),
          confirmPassword: z.string().min(1, t('errRequired')),
        })
        .refine((d) => d.newPassword === d.confirmPassword, {
          message: tpw('matchNo'),
          path: ['confirmPassword'],
        }),
    [t, tpw],
  );
  type Values = z.infer<typeof schema>;

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setError,
    formState: { errors, isSubmitting, isValid },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const newPassword = watch('newPassword');
  const confirmPassword = watch('confirmPassword');

  async function onSubmit(values: Values) {
    try {
      await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      reset();
      toast.success(tpw('changed'));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'unknown';
      if (code === 'wrong_current_password') {
        setError('currentPassword', { message: tpw('wrongCurrent') });
      } else {
        toast.error(tpw('invalid'));
      }
    }
  }

  const fieldClass = 'flex flex-col gap-1.5 text-sm';
  const labelClass = 'font-medium text-[var(--color-fg)]';

  return (
    <SettingsSection id="password" title={t('sectionPassword')} description={t('passwordDesc')}>
      <form onSubmit={handleSubmit(onSubmit)} className="flex max-w-md flex-col gap-4" noValidate>
        <label className={fieldClass}>
          <span className={labelClass}>{tpw('current')}</span>
          <Controller
            name="currentPassword"
            control={control}
            render={({ field }) => (
              <Password
                id={field.name}
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                onBlur={field.onBlur}
                inputRef={field.ref}
                toggleMask
                feedback={false}
                autoComplete="current-password"
                inputClassName={`w-full ${DARK_INPUT}`}
                className="w-full"
                invalid={!!errors.currentPassword}
              />
            )}
          />
          {errors.currentPassword && (
            <span role="alert" className="text-xs text-[var(--color-danger)]">
              {errors.currentPassword.message}
            </span>
          )}
        </label>

        <label className={fieldClass}>
          <span className={labelClass}>{tpw('new')}</span>
          <Controller
            name="newPassword"
            control={control}
            render={({ field }) => (
              <Password
                id={field.name}
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                onBlur={field.onBlur}
                inputRef={field.ref}
                toggleMask
                feedback={false}
                autoComplete="new-password"
                inputClassName={`w-full ${DARK_INPUT}`}
                className="w-full"
                invalid={!!errors.newPassword}
              />
            )}
          />
          <PasswordChecklist password={newPassword} />
        </label>

        <label className={fieldClass}>
          <span className={labelClass}>{tpw('confirm')}</span>
          <Controller
            name="confirmPassword"
            control={control}
            render={({ field }) => (
              <Password
                id={field.name}
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                onBlur={field.onBlur}
                inputRef={field.ref}
                toggleMask
                feedback={false}
                autoComplete="new-password"
                inputClassName={`w-full ${DARK_INPUT}`}
                className="w-full"
                invalid={!!errors.confirmPassword}
              />
            )}
          />
          {confirmPassword.length > 0 && (
            <span
              className={`flex items-center gap-1.5 text-xs ${errors.confirmPassword ? 'text-[var(--color-danger)]' : 'text-[var(--color-success)]'}`}
            >
              <i
                className={`pi ${errors.confirmPassword ? 'pi-times-circle' : 'pi-check-circle'}`}
                aria-hidden="true"
              />
              {errors.confirmPassword ? tpw('matchNo') : tpw('match')}
            </span>
          )}
        </label>

        <Button
          type="submit"
          label={isSubmitting ? tpw('changing') : tpw('changeBtn')}
          loading={isSubmitting}
          disabled={!isValid || !online || isSubmitting}
          size="small"
          className="self-start"
        />
        {!online && <span className="text-xs text-[var(--color-warning)]">{t('offline')}</span>}
      </form>
    </SettingsSection>
  );
}
