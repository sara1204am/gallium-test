'use client';

// Form Engine — per-field detail panel.
//
// FE-5. The right-hand panel of the visual editor. A tabbed surface that
// folds together (PLAN §2.2, §10):
//   - "Basics"      — type, key, i18n labels, catalog binding, icon-ish meta.
//   - "Validation"  — required + the XLSForm `constraint`/`relevant`/`calc`
//                     expressions (supersedes the v3 BlockEditor blocks).
//   - "QA coverage" — the FORM_QA_RULES MUST/SHOULD/NICE rule-coverage layer.
//
// Behavioural spec: casper-zn45/form-engine-ui/lib/fe-form-editor.js field
// editor + fe-common-fields.js. The v3 `BlockEditor.tsx` calc / validation /
// dependency concepts are re-expressed here as XLSForm validator slots; the
// superseded v3 builder files were removed in the Form Engine integration.

import { useCallback, useEffect, useId } from 'react';
import { Controller } from 'react-hook-form';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputSwitch } from 'primereact/inputswitch';
import { InputText } from 'primereact/inputtext';
import { TabPanel, TabView } from 'primereact/tabview';
import {
  isLeafField,
  type FieldElement,
  type FormEngineCatalog,
  type FormEngineFieldType,
  type LeafField,
  type SectionSentinel,
  type TableColumnDef,
} from '@ga10/shared';
import { FIELD_TYPE_CATALOG, isChoiceField } from '../editor/field-element';
import { ExpressionInput } from './ExpressionInput';
import { I18nLabelEditor } from './I18nLabelEditor';
import { QaCoveragePanel } from './QaCoveragePanel';
import type { QaBlock } from './qa-coverage';
import { syncQaMirror } from './qa-coverage';
import { draftToLeaf, useFieldDetail } from './useFieldDetail';

interface FieldDetailPanelProps {
  /** The element being edited, or `null` when nothing is selected. */
  element: FieldElement | null;
  /** Project language codes for the i18n label editor. */
  languages: string[];
  /** Catalogs available for choice-field binding. */
  catalogs: FormEngineCatalog[];
  /** Workbench-form columns available for leaf-field `linkedColumnKey`. */
  columns?: TableColumnDef[];
  /** Every leaf `key` in the form — for expression `${ref}` validation. */
  knownFields: ReadonlySet<string>;
  /** The QA block for the current field. */
  qa: QaBlock;
  /** True when this field's key existed at load time (rename-locked). */
  keyLocked: boolean;
  disabled?: boolean;
  /** Emit a rebuilt leaf field after any change. */
  onChange: (next: LeafField) => void;
  /** Emit an edited section sentinel. */
  onChangeSection: (next: SectionSentinel) => void;
  /** Emit the updated QA block. */
  onChangeQa: (next: QaBlock) => void;
}

/** The tabbed field-detail editor. */
export function FieldDetailPanel({
  element,
  languages,
  catalogs,
  columns,
  knownFields,
  qa,
  keyLocked,
  disabled,
  onChange,
  onChangeSection,
  onChangeQa,
}: FieldDetailPanelProps) {
  const t = useTranslations('formEngine.editor');

  if (element === null) {
    return (
      <aside style={styles.empty} aria-label={t('fieldDetail')}>
        <span className="material-symbols-outlined" aria-hidden style={styles.emptyIcon}>
          touch_app
        </span>
        <p>{t('selectAField')}</p>
      </aside>
    );
  }

  if (!isLeafField(element)) {
    return (
      <SectionDetail
        section={element}
        languages={languages}
        disabled={disabled}
        onChange={onChangeSection}
      />
    );
  }

  return (
    <LeafFieldDetail
      field={element}
      languages={languages}
      catalogs={catalogs}
      columns={columns ?? []}
      knownFields={knownFields}
      qa={qa}
      keyLocked={keyLocked}
      disabled={disabled}
      onChange={onChange}
      onChangeQa={onChangeQa}
    />
  );
}

/** Section-sentinel editor — just its multilingual heading text. */
function SectionDetail({
  section,
  languages,
  disabled,
  onChange,
}: {
  section: SectionSentinel;
  languages: string[];
  disabled?: boolean;
  onChange: (next: SectionSentinel) => void;
}) {
  const t = useTranslations('formEngine.editor');
  return (
    <aside style={styles.panel} aria-label={t('sectionDetail')}>
      <header style={styles.header}>
        <span className="material-symbols-outlined" aria-hidden style={styles.headerIcon}>
          segment
        </span>
        <h2 style={styles.headerTitle}>{t('sectionDetail')}</h2>
      </header>
      <div style={styles.body}>
        <I18nLabelEditor
          languages={languages}
          captionKey="sectionHeading"
          value={{ _key: section.text }}
          disabled={disabled}
          onChange={(next) =>
            onChange({ ...section, text: next._key ?? '' })
          }
        />
      </div>
    </aside>
  );
}

/** The tabbed leaf-field editor. */
function LeafFieldDetail({
  field,
  languages,
  catalogs,
  columns,
  knownFields,
  qa,
  keyLocked,
  disabled,
  onChange,
  onChangeQa,
}: {
  field: LeafField;
  languages: string[];
  catalogs: FormEngineCatalog[];
  columns: TableColumnDef[];
  knownFields: ReadonlySet<string>;
  qa: QaBlock;
  keyLocked: boolean;
  disabled?: boolean;
  onChange: (next: LeafField) => void;
  onChangeQa: (next: QaBlock) => void;
}) {
  const t = useTranslations('formEngine.editor');
  const tErr = useTranslations('formEngine.editor.fieldError');
  const form = useFieldDetail(field);
  const { control, watch, formState } = form;
  const headerId = useId();

  // Re-emit the rebuilt leaf field on every valid change.
  const emit = useCallback(() => {
    const draft = form.getValues();
    // Only block emit when there are actual validation errors on touched fields.
    const touchedErrors = Object.keys(formState.errors).filter(
      (key) => formState.touchedFields[key as keyof typeof formState.touchedFields],
    );
    if (touchedErrors.length > 0) return;
    onChange(draftToLeaf(draft, field.uid));
  }, [form, formState.errors, formState.touchedFields, field.uid, onChange]);

  useEffect(() => {
    const sub = watch(() => emit());
    return () => sub.unsubscribe();
  }, [watch, emit]);

  const type = watch('type');
  const typeOptions = FIELD_TYPE_CATALOG.map((e) => ({
    value: e.type,
    label: t(`fieldType.${e.labelKey}`),
  }));
  const catalogOptions = catalogs.map((c) => ({
    value: catalogCode(c),
    label: c.name,
  }));
  const linkedColumnOptions = [
    { value: '', label: t('linkedColumn.none') },
    ...columns.map((c) => ({ value: c.id, label: c.name })),
  ];

  return (
    <aside style={styles.panel} aria-label={t('fieldDetail')}>
      <header style={styles.header}>
        <h2 id={headerId} style={styles.headerTitle}>
          {field.label || field.key}
        </h2>
        <span style={styles.headerKey}>{field.key}</span>
      </header>

      <TabView aria-labelledby={headerId}>
        <TabPanel header={t('tab.basics')}>
          <div style={styles.body}>
            <FormField label={t('fieldTypeLabel')}>
              <Controller
                name="type"
                control={control}
                render={({ field: f }) => (
                  <Dropdown
                    inputId="fe-fd-type"
                    value={f.value}
                    options={typeOptions}
                    onChange={(e) => f.onChange(e.value as FormEngineFieldType)}
                    disabled={disabled}
                    style={{ width: '100%' }}
                  />
                )}
              />
            </FormField>

            <FormField
              label={t('fieldKeyLabel')}
              htmlFor="fe-fd-key"
              error={
                formState.errors.key
                  ? tErr(String(formState.errors.key.message))
                  : keyLocked
                    ? t('keyLockedHint')
                    : undefined
              }
            >
              <Controller
                name="key"
                control={control}
                render={({ field: f }) => (
                  <InputText
                    id="fe-fd-key"
                    value={f.value}
                    onChange={(e) => f.onChange(e.target.value)}
                    disabled={disabled || keyLocked}
                    invalid={!!formState.errors.key}
                    aria-label={t('fieldKeyLabel')}
                    style={{ width: '100%' }}
                  />
                )}
              />
            </FormField>

            <Controller
              name="label"
              control={control}
              render={({ field: f }) => (
                <I18nLabelEditor
                  languages={languages}
                  captionKey="fieldLabel"
                  value={f.value}
                  disabled={disabled}
                  onChange={f.onChange}
                />
              )}
            />

            {isChoiceField(type) && (
              <FormField label={t('catalogBinding')}>
                <Controller
                  name="catalogCode"
                  control={control}
                  render={({ field: f }) => (
                    <Dropdown
                      inputId="fe-fd-catalog"
                      value={f.value}
                      options={catalogOptions}
                      onChange={(e) => f.onChange(e.value ?? '')}
                      disabled={disabled}
                      showClear
                      placeholder={t('catalogNone')}
                      style={{ width: '100%' }}
                    />
                  )}
                />
              </FormField>
            )}

            <FormField label={t('linkedColumn.label')} help={t('linkedColumn.help')}>
              <Controller
                name="linkedColumnKey"
                control={control}
                render={({ field: f }) => (
                  <Dropdown
                    inputId="fe-fd-linked-column"
                    value={f.value || ''}
                    options={linkedColumnOptions}
                    onChange={(e) => f.onChange(e.value ?? '')}
                    disabled={disabled}
                    style={{ width: '100%' }}
                    aria-label={t('linkedColumn.label')}
                  />
                )}
              />
            </FormField>

            <FormField label={t('defaultValue')}>
              <Controller
                name="defaultValue"
                control={control}
                render={({ field: f }) => (
                  <InputText
                    id="fe-fd-default"
                    value={f.value}
                    onChange={(e) => f.onChange(e.target.value)}
                    disabled={disabled}
                    style={{ width: '100%' }}
                  />
                )}
              />
            </FormField>

            <ToggleRow label={t('hiddenField')}>
              <Controller
                name="hidden"
                control={control}
                render={({ field: f }) => (
                  <InputSwitch
                    checked={f.value}
                    onChange={(e) => f.onChange(e.value)}
                    disabled={disabled}
                    aria-label={t('hiddenField')}
                  />
                )}
              />
            </ToggleRow>
          </div>
        </TabPanel>

        <TabPanel header={t('tab.validation')}>
          <div style={styles.body}>
            <ToggleRow label={t('requiredField')}>
              <Controller
                name="required"
                control={control}
                render={({ field: f }) => (
                  <InputSwitch
                    checked={f.value}
                    onChange={(e) => f.onChange(e.value)}
                    disabled={disabled}
                    aria-label={t('requiredField')}
                  />
                )}
              />
            </ToggleRow>

            <Controller
              name="constraint"
              control={control}
              render={({ field: f }) => (
                <ExpressionInput
                  kind="constraint"
                  labelKey="constraintLabel"
                  value={f.value}
                  onChange={f.onChange}
                  knownFields={knownFields}
                  disabled={disabled}
                />
              )}
            />

            <Controller
              name="constraintMessage"
              control={control}
              render={({ field: f }) => (
                <I18nLabelEditor
                  languages={languages}
                  captionKey="constraintMessage"
                  value={f.value}
                  disabled={disabled}
                  multiline
                  onChange={f.onChange}
                />
              )}
            />

            <Controller
              name="relevant"
              control={control}
              render={({ field: f }) => (
                <ExpressionInput
                  kind="relevant"
                  labelKey="relevantLabel"
                  value={f.value}
                  onChange={f.onChange}
                  knownFields={knownFields}
                  disabled={disabled}
                />
              )}
            />

            {(type === 'calculate' || watch('calculation')) && (
              <Controller
                name="calculation"
                control={control}
                render={({ field: f }) => (
                  <ExpressionInput
                    kind="calculation"
                    labelKey="calculationLabel"
                    value={f.value}
                    onChange={f.onChange}
                    knownFields={knownFields}
                    disabled={disabled}
                  />
                )}
              />
            )}
          </div>
        </TabPanel>

        <TabPanel header={t('tab.qa')}>
          <div style={styles.body}>
            <QaCoveragePanel
              fieldType={type}
              qa={qa}
              disabled={disabled}
              onChange={onChangeQa}
            />
          </div>
        </TabPanel>
      </TabView>
    </aside>
  );
}

/** Compute the catalog `code` an option binds to (uid is the stable id). */
function catalogCode(catalog: FormEngineCatalog): string {
  return catalog.aliases[0] ?? catalog.uid ?? catalog.id;
}

/** Re-export so the editor can mirror validators into the QA block. */
export { syncQaMirror };

/** A labelled form-control wrapper. */
function FormField({
  label,
  htmlFor,
  error,
  help,
  children,
}: {
  label: string;
  /** id of the control this label describes. */
  htmlFor?: string;
  error?: string;
  /** Optional non-error helper text shown below the control. */
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div style={styles.formField}>
      <label style={styles.formLabel} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error && <p style={styles.formError}>{error}</p>}
      {!error && help && <p style={styles.formHelp}>{help}</p>}
    </div>
  );
}

/** A label + control toggle row. */
function ToggleRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div style={styles.toggleRow}>
      <span style={styles.formLabel}>{label}</span>
      {children}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    background: 'var(--color-bg)',
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
  },
  empty: {
    border: '1px dashed var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 32,
    textAlign: 'center',
    color: 'var(--color-muted)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
  },
  emptyIcon: { fontSize: 32 },
  header: {
    padding: '12px 14px',
    borderBottom: '1px solid var(--color-border)',
    display: 'flex',
    alignItems: 'baseline',
    gap: 8,
  },
  headerIcon: { fontSize: 20, color: 'var(--color-primary)' },
  headerTitle: { margin: 0, fontSize: 15, fontWeight: 600 },
  headerKey: {
    fontSize: 12,
    color: 'var(--color-muted)',
    fontFamily: 'var(--font-mono, monospace)',
  },
  body: { display: 'flex', flexDirection: 'column', gap: 12, padding: '4px 2px' },
  formField: { display: 'flex', flexDirection: 'column', gap: 4 },
  formLabel: { fontSize: 12, fontWeight: 500 },
  formError: { margin: 0, fontSize: 11, color: 'var(--color-danger)' },
  formHelp: { margin: 0, fontSize: 11, color: 'var(--color-muted)' },
  toggleRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
};
