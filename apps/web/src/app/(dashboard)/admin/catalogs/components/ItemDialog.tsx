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

// Shows "current / max" with color feedback: gray → amber (≥80%) → red (at limit).
function CharCount({ current, max }: { current: number; max: number }) {
  const pct = current / max;
  const color = pct >= 1 ? '#dc2626' : pct >= 0.8 ? '#d97706' : '#9ca3af';
  return (
    <span style={{ fontSize: 10.5, color, userSelect: 'none', whiteSpace: 'nowrap' }}>
      {current}/{max}
    </span>
  );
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
      .max(100, t('catalogs.workbench.valueTooLong', { max: 100 }))
      .refine((v) => !existingCodes.includes(v), {
        message: t('catalogs.workbench.duplicateInCatalog'),
      }),
    parentItemId: z.string().nullable(),
    labels: z.record(z.string().max(255, t('catalogs.workbench.valueTooLong', { max: 255 }))),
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
    mode: 'onChange',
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
  const labelsValues = watch('labels');
  // Fill-all is only useful when at least one label provides a source to translate from.
  const hasAnyLabelValue = Object.values(labelsValues).some((v) => v?.trim());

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
        <Button
          label={t('catalogs.workbench.aiFillRow')}
          icon="pi pi-sparkles"
          outlined
          severity="help"
          loading={aiBusy}
          disabled={!hasAnyLabelValue}
          onClick={() =>
            onAiFill(snapshot(), (merged) => {
              const current = getValues('labels');
              setValue('labels', { ...current, ...merged }, { shouldDirty: true });
            })
          }
        />
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Button
          label={t('catalogs.workbench.cancel')}
          icon="pi pi-times"
          text
          disabled={aiBusy}
          onClick={onClose}
        />
        <Button
          label={
            mode === 'create'
              ? t('catalogs.workbench.create')
              : t('catalogs.workbench.save')
          }
          icon={saving ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
          disabled={saving || aiBusy}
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
                  maxLength={100}
                  disabled={aiBusy}
                  autoFocus
                />
            )}
          />
          <div style={{ minHeight: 18, marginTop: 2 }}>
            {errors.code ? (
              <div className="field-error" style={{ margin: 0 }}>{errors.code.message}</div>
            ) : (
              code.length > 0 && <CharCount current={code.length} max={100} />
            )}
          </div>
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
                  disabled={aiBusy}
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

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 5 }}>
        <label className="field-label" style={{ margin: 0 }}>{t('catalogs.workbench.labels')}</label>
        {aiBusy && (
          <span className="ai-running" style={{ fontSize: 12 }}>
            <i className="pi pi-spin pi-spinner" />
            {t('catalogs.workbench.aiGenerating')}
          </span>
        )}
      </div>
      <div
        style={{
          border: '1px solid #e5e7eb',
          borderRadius: 8,
          padding: '6px 12px',
          background: '#fafbfd',
          opacity: aiBusy ? 0.55 : 1,
          transition: 'opacity 0.15s ease',
          pointerEvents: aiBusy ? 'none' : undefined,
        }}
      >
        {ALL_LOCALES.map((locale) => {
          const cfg = LOCALE_CONFIG[locale];
          const labelLen = labelsValues[locale]?.length ?? 0;
          const labelError = (errors.labels as Record<string, { message?: string }> | undefined)?.[locale];
          return (
            <div key={locale}>
              <div className="lang-input-row">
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
                      maxLength={255}
                      invalid={!!labelError}
                    />
                  )}
                />
                {/* Inline counter — only visible when field has content */}
                <span style={{ minWidth: 46, textAlign: 'right' }}>
                  {labelLen > 0 && <CharCount current={labelLen} max={255} />}
                </span>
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
              {labelError && (
                <div className="field-error" style={{ marginBottom: 4 }}>
                  {labelError.message}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
