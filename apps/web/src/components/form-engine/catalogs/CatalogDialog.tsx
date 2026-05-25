'use client';

// Form Engine — Catalogs / New-or-Edit catalog dialog (spec §7).
//
// Modal with the catalog meta fields: Catalog name* / Display title /
// Description / Notes. React Hook Form + Zod validation; Cancel / Save. On save
// the parent runs `useCreateCatalog` (create) or `useUpdateCatalog` (edit) — the
// dialog only validates + emits the cleaned values.

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';

/** The cleaned values the dialog emits on a valid save. */
export interface CatalogDialogValues {
  name: string;
  title: string;
  description: string;
  note: string;
}

export interface CatalogDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial?: Partial<CatalogDialogValues>;
  saving?: boolean;
  onClose: () => void;
  onSave: (values: CatalogDialogValues) => void;
}

const NAME_MAX = 120;
const TITLE_MAX = 200;
const DESC_MAX = 500;
const NOTE_MAX = 500;

export function CatalogDialog({
  open,
  mode,
  initial,
  saving,
  onClose,
  onSave,
}: CatalogDialogProps) {
  const t = useTranslations('formEngine.catalogs');

  const schema = z.object({
    name: z
      .string()
      .trim()
      .min(1, t('required'))
      .max(NAME_MAX, t('nameTooLong', { max: NAME_MAX })),
    title: z.string().max(TITLE_MAX, t('nameTooLong', { max: TITLE_MAX })),
    description: z.string().max(DESC_MAX, t('nameTooLong', { max: DESC_MAX })),
    note: z.string().max(NOTE_MAX, t('nameTooLong', { max: NOTE_MAX })),
  });

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CatalogDialogValues>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: { name: '', title: '', description: '', note: '' },
  });

  useEffect(() => {
    if (open) {
      reset({
        name: initial?.name ?? '',
        title: initial?.title ?? '',
        description: initial?.description ?? '',
        note: initial?.note ?? '',
      });
    }
  }, [open, initial, reset]);

  function onValid(values: CatalogDialogValues) {
    onSave({
      name: values.name.trim(),
      title: values.title.trim(),
      description: values.description.trim(),
      note: values.note.trim(),
    });
  }

  const footer = (
    <div>
      <Button
        label={t('cancel')}
        icon="pi pi-times"
        text
        onClick={onClose}
        disabled={saving}
      />
      <Button
        label={t('save')}
        icon="pi pi-check"
        loading={saving}
        onClick={() => {
          void handleSubmit(onValid)();
        }}
      />
    </div>
  );

  return (
    <Dialog
      visible={open}
      onHide={onClose}
      header={mode === 'create' ? t('dialogCreateTitle') : t('dialogEditTitle')}
      style={{ width: 520, maxWidth: '95vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      <form
        className="fe-cat-dialog-form"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit(onValid)();
        }}
        noValidate
      >
        <div className="fe-cat-dialog-field">
          <label className="fe-cat-dialog-label" htmlFor="fe-cat-name">
            {t('fieldName')} <span className="fe-cat-required">*</span>
          </label>
          <Controller
            name="name"
            control={control}
            render={({ field }) => (
              <InputText
                {...field}
                id="fe-cat-name"
                className="fe-cat-dialog-input"
                invalid={!!errors.name}
                maxLength={NAME_MAX}
                placeholder={t('namePlaceholder')}
                autoFocus
              />
            )}
          />
          {errors.name && (
            <p className="fe-cat-dialog-error">{errors.name.message}</p>
          )}
        </div>

        <div className="fe-cat-dialog-field">
          <label className="fe-cat-dialog-label" htmlFor="fe-cat-title">
            {t('fieldTitle')}
          </label>
          <Controller
            name="title"
            control={control}
            render={({ field }) => (
              <InputText
                {...field}
                id="fe-cat-title"
                className="fe-cat-dialog-input"
                invalid={!!errors.title}
                maxLength={TITLE_MAX}
                placeholder={t('titlePlaceholder')}
              />
            )}
          />
          {errors.title && (
            <p className="fe-cat-dialog-error">{errors.title.message}</p>
          )}
        </div>

        <div className="fe-cat-dialog-field">
          <label className="fe-cat-dialog-label" htmlFor="fe-cat-desc">
            {t('fieldDescription')}
          </label>
          <Controller
            name="description"
            control={control}
            render={({ field }) => (
              <InputTextarea
                {...field}
                id="fe-cat-desc"
                className="fe-cat-dialog-input"
                rows={2}
                autoResize
                maxLength={DESC_MAX}
                invalid={!!errors.description}
              />
            )}
          />
          {errors.description && (
            <p className="fe-cat-dialog-error">{errors.description.message}</p>
          )}
        </div>

        <div className="fe-cat-dialog-field">
          <label className="fe-cat-dialog-label" htmlFor="fe-cat-note">
            {t('fieldNotes')}
          </label>
          <Controller
            name="note"
            control={control}
            render={({ field }) => (
              <InputTextarea
                {...field}
                id="fe-cat-note"
                className="fe-cat-dialog-input"
                rows={2}
                autoResize
                maxLength={NOTE_MAX}
                invalid={!!errors.note}
              />
            )}
          />
          {errors.note && (
            <p className="fe-cat-dialog-error">{errors.note.message}</p>
          )}
        </div>
      </form>
    </Dialog>
  );
}
