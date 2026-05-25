'use client';

import { useEffect } from 'react';
import type { ReactElement } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { LOCALE_CONFIG, type Locale } from '@/hooks/useCatalogTranslation';
import type { CatalogRow, CatalogItemRow } from './types';

// Canonical locale order. `ALL_LOCALES` is the source of truth in
// `@/hooks/useCatalogTranslation`; it is mirrored here as a typed key list over
// `LOCALE_CONFIG` so the dialog iterates every supported language.
const ALL_LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const satisfies readonly Locale[];

interface ItemDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: Partial<CatalogItemRow> & { parentItemId?: string | null };
  catalog: CatalogRow;
  parentCatalog: CatalogRow | null;
  parentItems: CatalogItemRow[];
  existingCodes: string[];
  crossCatalog: Map<string, string[]>;
  aiBusy: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (data: {
    code: string;
    parentItemId: string | null;
    labelTranslations: Record<string, string>;
  }) => void;
  onAiFill: (
    snapshot: { code: string; labelTranslations: Record<string, string> },
    merge: (r: Record<string, string>) => void,
    onlyLocales?: Locale[],
    overwrite?: boolean,
  ) => void;
}

interface FormValues {
  code: string;
  parentItemId: string | null;
  labels: Record<string, string>;
}

function parentDisplay(item: CatalogItemRow): string {
  return item.label ?? item.code;
}

function emptyLabels(): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const locale of ALL_LOCALES) labels[locale] = '';
  return labels;
}

export function ItemDialog(props: ItemDialogProps): ReactElement | null {
  const {
    open,
    mode,
    initial,
    catalog,
    parentCatalog,
    parentItems,
    existingCodes,
    crossCatalog,
    aiBusy,
    saving,
    onClose,
    onSave,
    onAiFill,
  } = props;

  const t = useTranslations('dashboardPages');

  const schema = z.object({
    code: z
      .string()
      .trim()
      .min(1, t('catalogs.workbench.requiredValue'))
      .refine((v) => !existingCodes.includes(v), {
        message: t('catalogs.workbench.duplicateInCatalog'),
      }),
    parentItemId: z.string().nullable(),
    labels: z.record(z.string()),
  }).refine((data) => !(parentCatalog && !data.parentItemId), {
    message: t('catalogs.workbench.parentRequired'),
    path: ['parentItemId'],
  });

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { code: '', parentItemId: null, labels: emptyLabels() },
  });

  // Reset the form whenever the dialog opens.
  useEffect(() => {
    if (!open) return;
    const labels = emptyLabels();
    for (const locale of ALL_LOCALES) {
      labels[locale] = initial.labelTranslations?.[locale] ?? '';
    }
    reset({
      code: initial.code ?? '',
      parentItemId: initial.parentItemId ?? null,
      labels,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const code = watch('code');

  // Non-blocking cross-catalog warning (blocking duplicateInCatalog handled by schema).
  const crossNames =
    code && !existingCodes.includes(code) ? crossCatalog.get(code) : undefined;

  function sanitizeCode(v: string): string {
    return v.replace(/[^a-z0-9_-]/gi, '').toLowerCase();
  }

  function snapshot(): { code: string; labelTranslations: Record<string, string> } {
    const values = getValues();
    return { code: values.code, labelTranslations: { ...values.labels } };
  }

  function onSubmit(values: FormValues): void {
    onSave({
      code: values.code.trim(),
      parentItemId: parentCatalog ? values.parentItemId : null,
      labelTranslations: { ...values.labels },
    });
  }

  if (!catalog) return null;

  const header = (
    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <i className={`pi ${catalog.icon || 'pi-tag'}`} />
      {mode === 'create'
        ? t('catalogs.workbench.addItem')
        : t('catalogs.workbench.itemDetails')}
      <Tag value={catalog.name ?? catalog.code} severity="info" style={{ marginLeft: 8 }} />
    </span>
  );

  const footer = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <div>
        {mode === 'edit' && (
          <Button
            label={t('catalogs.workbench.aiFillRow')}
            icon={aiBusy ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
            size="small"
            outlined
            severity="help"
            disabled={aiBusy}
            onClick={() =>
              onAiFill(snapshot(), (merged) => {
                const current = getValues('labels');
                setValue('labels', { ...current, ...merged }, { shouldDirty: true });
              })
            }
          />
        )}
      </div>
      <div>
        <Button
          label={t('catalogs.workbench.cancel')}
          icon="pi pi-times"
          text
          onClick={onClose}
        />
        <Button
          label={
            mode === 'create'
              ? t('catalogs.workbench.create')
              : t('catalogs.workbench.save')
          }
          icon={saving ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
          disabled={saving}
          onClick={handleSubmit(onSubmit)}
        />
      </div>
    </div>
  );

  return (
    <Dialog
      visible={open}
      onHide={onClose}
      header={header}
      style={{ width: 640, maxWidth: '95vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      <div className="form-grid" style={{ marginBottom: 12 }}>
        <div>
          <label className="field-label">{t('catalogs.workbench.code')}</label>
          <Controller
            control={control}
            name="code"
            render={({ field }) => (
              <InputText
                value={field.value}
                onChange={(e) => field.onChange(sanitizeCode(e.target.value))}
                onBlur={field.onBlur}
                style={{ width: '100%', fontFamily: 'ui-monospace, monospace' }}
                invalid={!!errors.code}
                placeholder="kebab-case"
                autoFocus
              />
            )}
          />
          {errors.code && <div className="field-error">{errors.code.message}</div>}
          {!errors.code && crossNames && crossNames.length > 0 && (
            <div
              style={{
                marginTop: 4,
                color: '#92400e',
                background: '#fef3c7',
                padding: '4px 8px',
                borderRadius: 5,
                fontSize: 11.5,
              }}
            >
              <i className="pi pi-info-circle" style={{ marginRight: 4 }} />
              {t('catalogs.workbench.duplicateAcrossCatalogsBody')} {crossNames.join(', ')}
            </div>
          )}
        </div>
        {parentCatalog && (
          <div>
            <label className="field-label">
              {t('catalogs.workbench.parent')}{' '}
              <span
                className="dim"
                style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}
              >
                ({parentCatalog.name ?? parentCatalog.code})
              </span>
            </label>
            <Controller
              control={control}
              name="parentItemId"
              render={({ field }) => (
                <Dropdown
                  value={field.value}
                  options={parentItems.map((p) => ({
                    label: parentDisplay(p),
                    value: p.id,
                    item: p,
                  }))}
                  onChange={(e) => field.onChange(e.value ?? null)}
                  optionLabel="label"
                  optionValue="value"
                  filter
                  placeholder={t('catalogs.workbench.addParent')}
                  style={{ width: '100%' }}
                  invalid={!!errors.parentItemId}
                  itemTemplate={(opt: { item: CatalogItemRow; label: string }) => (
                    <span>
                      <span className="cell-value" style={{ marginRight: 6 }}>
                        {opt.item.code}
                      </span>
                      {opt.label}
                    </span>
                  )}
                />
              )}
            />
            {errors.parentItemId && (
              <div className="field-error">{errors.parentItemId.message}</div>
            )}
          </div>
        )}
      </div>

      <label className="field-label">{t('catalogs.workbench.labels')}</label>
      <div
        style={{
          border: '1px solid #e5e7eb',
          borderRadius: 8,
          padding: '6px 12px',
          background: '#fafbfd',
        }}
      >
        {ALL_LOCALES.map((locale) => {
          const cfg = LOCALE_CONFIG[locale];
          return (
            <div key={locale} className="lang-input-row">
              <span className="lang-name">
                <span style={{ fontSize: 16 }}>{cfg.flag}</span>
                {cfg.label}
                <span className="lang-code">{locale}</span>
              </span>
              <Controller
                control={control}
                name={`labels.${locale}`}
                render={({ field }) => (
                  <InputText
                    value={field.value ?? ''}
                    onChange={(e) => field.onChange(e.target.value)}
                    dir={cfg.dir}
                    style={{ width: '100%', fontSize: 13.5 }}
                    placeholder={code || '—'}
                  />
                )}
              />
              <Button
                icon="pi pi-sparkles"
                rounded
                text
                size="small"
                tooltip={t('catalogs.workbench.aiFillRow')}
                tooltipOptions={{ position: 'left' }}
                disabled={aiBusy}
                onClick={() =>
                  onAiFill(
                    snapshot(),
                    (merged) => {
                      const next = merged[locale];
                      if (next !== undefined) {
                        setValue(`labels.${locale}`, next, { shouldDirty: true });
                      }
                    },
                    [locale],
                    true,
                  )
                }
                style={{ color: '#7c3aed' }}
              />
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
