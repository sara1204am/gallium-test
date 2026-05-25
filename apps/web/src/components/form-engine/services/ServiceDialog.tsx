'use client';

// Form Engine — Services / New-or-Edit service dialog (spec §8).
//
// Modal with the service meta + branding fields: Service name* / Description /
// Tab color (color picker + hex input, default #3b82f6) / Tab label (short) /
// Tab icon (a Material Symbols name — rendered as a live text preview, NOT a
// PrimeIcon). React Hook Form + Zod validation; Cancel / Save. On save the parent
// runs `useCreateService` (create) or `useUpdateService` (edit) — the dialog only
// validates + emits the cleaned values.

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { ColorPicker } from 'primereact/colorpicker';

/** The cleaned values the dialog emits on a valid save. */
export interface ServiceDialogValues {
  name: string;
  description: string;
  color: string;
  tabLabel: string;
  icon: string;
}

export interface ServiceDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial?: Partial<ServiceDialogValues>;
  saving?: boolean;
  onClose: () => void;
  onSave: (values: ServiceDialogValues) => void;
}

const NAME_MAX = 120;
const DESC_MAX = 500;
const TAB_LABEL_MAX = 40;
const ICON_MAX = 60;
export const DEFAULT_COLOR = '#3b82f6';

/** `#rgb` or `#rrggbb`, hash optional (the ColorPicker emits a hex without it). */
const HEX_RE = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Normalize any hex the picker / input produces to a leading-`#` lowercase form. */
function normalizeHex(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return DEFAULT_COLOR;
  return (trimmed.startsWith('#') ? trimmed : `#${trimmed}`).toLowerCase();
}

export function ServiceDialog({
  open,
  mode,
  initial,
  saving,
  onClose,
  onSave,
}: ServiceDialogProps) {
  const t = useTranslations('formEngine.services');

  const schema = z.object({
    name: z
      .string()
      .trim()
      .min(1, t('required'))
      .max(NAME_MAX, t('nameTooLong', { max: NAME_MAX })),
    description: z.string().max(DESC_MAX, t('nameTooLong', { max: DESC_MAX })),
    color: z.string().regex(HEX_RE, t('colorInvalid')),
    tabLabel: z.string().max(TAB_LABEL_MAX, t('nameTooLong', { max: TAB_LABEL_MAX })),
    icon: z.string().max(ICON_MAX, t('nameTooLong', { max: ICON_MAX })),
  });

  const {
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<ServiceDialogValues>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: {
      name: '',
      description: '',
      color: DEFAULT_COLOR,
      tabLabel: '',
      icon: '',
    },
  });

  useEffect(() => {
    if (open) {
      reset({
        name: initial?.name ?? '',
        description: initial?.description ?? '',
        color: normalizeHex(initial?.color ?? DEFAULT_COLOR),
        tabLabel: initial?.tabLabel ?? '',
        icon: initial?.icon ?? '',
      });
    }
  }, [open, initial, reset]);

  const colorValue = watch('color');
  const iconValue = watch('icon');

  function onValid(values: ServiceDialogValues) {
    onSave({
      name: values.name.trim(),
      description: values.description.trim(),
      color: normalizeHex(values.color),
      tabLabel: values.tabLabel.trim(),
      icon: values.icon.trim(),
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
        className="fe-svc-dialog-form"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit(onValid)();
        }}
        noValidate
      >
        <div className="fe-svc-dialog-field">
          <label className="fe-svc-dialog-label" htmlFor="fe-svc-name">
            {t('fieldName')} <span className="fe-svc-required">*</span>
          </label>
          <Controller
            name="name"
            control={control}
            render={({ field }) => (
              <InputText
                {...field}
                id="fe-svc-name"
                className="fe-svc-dialog-input"
                invalid={!!errors.name}
                maxLength={NAME_MAX}
                placeholder={t('namePlaceholder')}
                autoFocus
              />
            )}
          />
          {errors.name && (
            <p className="fe-svc-dialog-error">{errors.name.message}</p>
          )}
        </div>

        <div className="fe-svc-dialog-field">
          <label className="fe-svc-dialog-label" htmlFor="fe-svc-desc">
            {t('fieldDescription')}
          </label>
          <Controller
            name="description"
            control={control}
            render={({ field }) => (
              <InputTextarea
                {...field}
                id="fe-svc-desc"
                className="fe-svc-dialog-input"
                rows={2}
                autoResize
                maxLength={DESC_MAX}
                invalid={!!errors.description}
              />
            )}
          />
          {errors.description && (
            <p className="fe-svc-dialog-error">{errors.description.message}</p>
          )}
        </div>

        <div className="fe-svc-dialog-field">
          <label className="fe-svc-dialog-label" htmlFor="fe-svc-color">
            {t('fieldColor')}
          </label>
          <div className="fe-svc-color-row">
            <Controller
              name="color"
              control={control}
              render={({ field }) => (
                <>
                  <ColorPicker
                    // ColorPicker emits a bare hex (no `#`); keep RHF state with
                    // the leading hash so the text input + preview stay in sync.
                    value={field.value.replace(/^#/, '')}
                    onChange={(e) =>
                      field.onChange(normalizeHex(String(e.value ?? '')))
                    }
                  />
                  <InputText
                    id="fe-svc-color"
                    className="fe-svc-color-hex"
                    value={field.value}
                    onChange={(e) => field.onChange(e.target.value)}
                    onBlur={() => field.onChange(normalizeHex(field.value))}
                    invalid={!!errors.color}
                    maxLength={7}
                    placeholder={DEFAULT_COLOR}
                  />
                </>
              )}
            />
            <span
              className="fe-svc-color-swatch"
              aria-hidden
              style={{
                background: HEX_RE.test(colorValue)
                  ? normalizeHex(colorValue)
                  : 'transparent',
              }}
            />
          </div>
          {errors.color && (
            <p className="fe-svc-dialog-error">{errors.color.message}</p>
          )}
        </div>

        <div className="fe-svc-dialog-field">
          <label className="fe-svc-dialog-label" htmlFor="fe-svc-tablabel">
            {t('fieldTabLabel')}
          </label>
          <Controller
            name="tabLabel"
            control={control}
            render={({ field }) => (
              <InputText
                {...field}
                id="fe-svc-tablabel"
                className="fe-svc-dialog-input"
                invalid={!!errors.tabLabel}
                maxLength={TAB_LABEL_MAX}
                placeholder={t('tabLabelPlaceholder')}
              />
            )}
          />
          {errors.tabLabel && (
            <p className="fe-svc-dialog-error">{errors.tabLabel.message}</p>
          )}
        </div>

        <div className="fe-svc-dialog-field">
          <label className="fe-svc-dialog-label" htmlFor="fe-svc-icon">
            {t('fieldIcon')}
          </label>
          <div className="fe-svc-icon-row">
            <Controller
              name="icon"
              control={control}
              render={({ field }) => (
                <InputText
                  {...field}
                  id="fe-svc-icon"
                  className="fe-svc-dialog-input"
                  invalid={!!errors.icon}
                  maxLength={ICON_MAX}
                  placeholder={t('iconPlaceholder')}
                />
              )}
            />
            {/* The value is a Material Symbols name — show it as plain text, NOT
                forced through `pi pi-*`. */}
            {iconValue.trim() && (
              <span className="fe-svc-icon-preview" title={iconValue.trim()}>
                {iconValue.trim()}
              </span>
            )}
          </div>
          <p className="fe-svc-dialog-help">{t('iconHelp')}</p>
          {errors.icon && (
            <p className="fe-svc-dialog-error">{errors.icon.message}</p>
          )}
        </div>
      </form>
    </Dialog>
  );
}
