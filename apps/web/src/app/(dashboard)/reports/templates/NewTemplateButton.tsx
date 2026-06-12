'use client';
import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

export default function NewTemplateButton() {
  const t = useTranslations('reports.templates');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [apiError, setApiError] = useState('');

  const schema = z.object({
    name: z.string().trim().min(1, t('createDialog.nameRequired')),
  });

  type FormValues = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
    setFocus
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '' },
    mode: 'onSubmit',
  });

  const openDialog = useCallback(() => {
    reset({ name: '' });
    setApiError('');
    setOpen(true);
    setTimeout(() => setFocus('name'), 100);
  }, [reset, setFocus]);

  const onSubmit = async (data: FormValues) => {
    setApiError('');
    try {
      const csrf = document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('ga10_csrf='))?.split('=')[1];
      const res = await fetch('/api/reports/templates', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({ name: data.name }),
      });
      if (!res.ok) throw new Error('Failed');
      const { id } = await res.json() as { id: string };
      router.push(`/reports/designer/${id}`);
    } catch {
      setApiError(t('createDialog.createError'));
    }
  };

  const footer = (
    <div className="flex justify-end gap-2">
      <Button
        type="button"
        label={t('createDialog.cancel')}
        severity="secondary"
        outlined
        onClick={() => setOpen(false)}
        disabled={isSubmitting}
      />
      <Button
        type="submit"
        form="new-template-form"
        label={isSubmitting ? t('createDialog.creating') : t('createDialog.create')}
        icon="pi pi-arrow-right"
        iconPos="right"
        loading={isSubmitting}
      />
    </div>
  );

  return (
    <>
      <Button
        label={t('newTemplate')}
        icon="pi pi-plus"
        onClick={openDialog}
      />

      <Dialog
        header={t('createDialog.title')}
        visible={open}
        onHide={() => !isSubmitting && setOpen(false)}
        style={{ width: '420px' }}
        footer={footer}
        closable={!isSubmitting}
      >
        <form id="new-template-form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-2 pt-1" noValidate>
          <label className="text-sm font-medium text-[var(--color-fg)]">
            {t('createDialog.nameLabel')}
          </label>
          <InputText
            {...register('name')}
            placeholder={t('createDialog.namePlaceholder')}
            className="w-full"
            invalid={!!errors.name}
            disabled={isSubmitting}
          />
          {errors.name && <p className="text-xs text-[var(--color-danger)]">{errors.name.message}</p>}
          {apiError && <p className="text-xs text-[var(--color-danger)]">{apiError}</p>}
        </form>
      </Dialog>
    </>
  );
}
