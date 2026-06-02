'use client';

import type React from 'react';
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import type { CatalogRow } from './types';

interface CatalogDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: Partial<CatalogRow> & { parentCatalogId?: string | null };
  parentOptions: { label: string; value: string; icon: string | null }[];
  onClose: () => void;
  onSave: (data: {
    code: string;
    name: string;
    nameTranslations?: Record<string, string>;
    description?: string;
    parentCatalogId: string | null;
    icon: string;
  }) => void;
}

const ICON_OPTIONS = [
  'pi-folder',
  'pi-globe',
  'pi-flag',
  'pi-building',
  'pi-map-marker',
  'pi-tag',
  'pi-box',
  'pi-th-large',
  'pi-list',
  'pi-sitemap',
  'pi-book',
  'pi-bookmark',
  'pi-star',
  'pi-bolt',
] as const;

type CatalogFormValues = {
  name: string;
  code: string;
  description?: string;
  parentCatalogId: string;
  icon: string;
};

// Shows "current / max" with color feedback: gray → amber (≥80%) → red (at limit).
function CharCount({ current, max }: { current: number; max: number }) {
  const pct = current / max;
  const color = pct >= 1 ? '#dc2626' : pct >= 0.8 ? '#d97706' : '#9ca3af';
  return (
    <span style={{ float: 'right', fontSize: 11, color, userSelect: 'none' }}>
      {current} / {max}
    </span>
  );
}

export function CatalogDialog(props: CatalogDialogProps): React.ReactElement | null {
  const { open, mode, initial, parentOptions, onClose, onSave } = props;
  const t = useTranslations('dashboardPages');

  const catalogSchema = z.object({
    name: z.string().min(1, t('catalogs.workbench.requiredValue')).max(255, t('catalogs.workbench.valueTooLong', { max: 255 })),
    code: z.string().min(1, t('catalogs.workbench.requiredValue')).max(100, t('catalogs.workbench.valueTooLong', { max: 100 })).regex(/^[a-z0-9_-]+$/, t('catalogs.workbench.requiredValue')),
    description: z.string().max(500, t('catalogs.workbench.valueTooLong', { max: 500 })).optional(),
    parentCatalogId: z.string(),
    icon: z.string().min(1).max(50),
  });

  const { control, handleSubmit, reset, watch, formState: { errors } } = useForm<CatalogFormValues>({
    resolver: zodResolver(catalogSchema),
    mode: 'onChange',
    defaultValues: {
      name: '',
      code: '',
      description: '',
      parentCatalogId: '',
      icon: 'pi-folder',
    },
  });

  const nameValue = watch('name');
  const descValue = watch('description');

  useEffect(() => {
    if (open) {
      reset({
        name: initial.name ?? '',
        code: initial.code ?? '',
        description: initial.description ?? '',
        parentCatalogId: initial.parentCatalogId ?? '',
        icon: initial.icon ?? 'pi-folder',
      });
    }
  }, [open, initial, reset]);

  function onValid(values: CatalogFormValues): void {
    onSave({
      name: values.name.trim(),
      code: values.code.trim(),
      description: values.description?.trim() || undefined,
      parentCatalogId: values.parentCatalogId === '' ? null : values.parentCatalogId,
      icon: values.icon || 'pi-folder',
    });
  }

  const parentDropdownOptions = [
    { label: t('catalogs.workbench.rootCatalog'), value: '', icon: null },
    ...parentOptions,
  ];

  const iconDropdownOptions = ICON_OPTIONS.map((i) => ({ label: i, value: i }));

  const footer = (
    <div>
      <Button
        label={t('catalogs.workbench.cancel')}
        icon="pi pi-times"
        text
        onClick={onClose}
      />
      <Button
        label={mode === 'create' ? t('catalogs.workbench.create') : t('catalogs.workbench.save')}
        icon="pi pi-check"
        onClick={() => { void handleSubmit(onValid)(); }}
      />
    </div>
  );

  return (
    <Dialog
      visible={open}
      onHide={onClose}
      header={
        mode === 'create'
          ? t('catalogs.workbench.newRootCatalog')
          : t('catalogs.workbench.catalogDetails')
      }
      style={{ width: 540, maxWidth: '95vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      <form
        onSubmit={(e) => { e.preventDefault(); void handleSubmit(onValid)(); }}
        noValidate
      >
        <div className="form-grid">
          {/* Name */}
          <div>
            <label className="field-label">
              {t('catalogs.workbench.name')}
            </label>
            <Controller
              name="name"
              control={control}
              render={({ field }) => (
                <InputText
                  {...field}
                  style={{ width: '100%' }}
                  invalid={!!errors.name}
                  maxLength={255}
                  autoFocus
                />
              )}
            />
            <div style={{ minHeight: 18, marginTop: 2 }}>
              {errors.name ? (
                <div className="field-error" style={{ margin: 0 }}>
                  {errors.name.message ?? t('catalogs.workbench.requiredValue')}
                </div>
              ) : (
                nameValue.length > 0 && <CharCount current={nameValue.length} max={255} />
              )}
            </div>
          </div>

          {/* Code */}
          <div>
            <label className="field-label">
              {t('catalogs.workbench.code')}
            </label>
            <Controller
              name="code"
              control={control}
              render={({ field }) => (
                <InputText
                  {...field}
                  onChange={(e) => {
                    field.onChange(
                      e.target.value.replace(/[^a-z0-9_-]/g, '').toLowerCase(),
                    );
                  }}
                  style={{ width: '100%', fontFamily: 'ui-monospace, monospace' }}
                  invalid={!!errors.code}
                  maxLength={100}
                  readOnly={mode === 'edit'}
                  placeholder="kebab-case"
                />
              )}
            />
            {errors.code && (
              <div className="field-error">
                {errors.code.message ?? t('catalogs.workbench.requiredValue')}
              </div>
            )}
          </div>

          {/* Description */}
          <div className="full">
            <label className="field-label">
              {t('catalogs.workbench.description')}
            </label>
            <Controller
              name="description"
              control={control}
              render={({ field }) => (
                <InputTextarea
                  {...field}
                  style={{ width: '100%' }}
                  rows={2}
                  autoResize
                  maxLength={500}
                  invalid={!!errors.description}
                />
              )}
            />
            <div style={{ minHeight: 18, marginTop: 2 }}>
              {errors.description ? (
                <div className="field-error" style={{ margin: 0 }}>
                  {errors.description.message}
                </div>
              ) : (
                (descValue?.length ?? 0) > 0 && (
                  <CharCount current={descValue?.length ?? 0} max={500} />
                )
              )}
            </div>
          </div>

          {/* Parent catalog */}
          <div>
            <label className="field-label">
              {t('catalogs.workbench.parentCatalog')}
            </label>
            <Controller
              name="parentCatalogId"
              control={control}
              render={({ field }) => (
                <Dropdown
                  value={field.value}
                  options={parentDropdownOptions}
                  onChange={(e) => field.onChange(e.value as string)}
                  optionLabel="label"
                  optionValue="value"
                  style={{ width: '100%' }}
                  placeholder={t('catalogs.workbench.rootCatalog')}
                  itemTemplate={(opt: { label: string; value: string; icon: string | null }) => (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {opt.icon && (
                        <i className={`pi ${opt.icon}`} style={{ fontSize: 12, color: '#6b7280' }} />
                      )}
                      {opt.label}
                    </span>
                  )}
                />
              )}
            />
          </div>

          {/* Icon */}
          <div>
            <label className="field-label">
              {t('catalogs.workbench.icon')}
            </label>
            <Controller
              name="icon"
              control={control}
              render={({ field }) => (
                <Dropdown
                  value={field.value}
                  options={iconDropdownOptions}
                  onChange={(e) => field.onChange(e.value as string)}
                  optionLabel="label"
                  optionValue="value"
                  style={{ width: '100%' }}
                  itemTemplate={(opt: { label: string; value: string }) => (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <i className={`pi ${opt.value}`} style={{ fontSize: 14 }} />
                      <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{opt.value}</span>
                    </span>
                  )}
                  valueTemplate={(opt: { label: string; value: string } | null) =>
                    opt ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <i className={`pi ${opt.value}`} style={{ fontSize: 14 }} />
                        <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{opt.value}</span>
                      </span>
                    ) : null
                  }
                />
              )}
            />
          </div>
        </div>
      </form>
    </Dialog>
  );
}
