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

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Controller } from 'react-hook-form';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputSwitch } from 'primereact/inputswitch';
import { InputText } from 'primereact/inputtext';
import { TabPanel, TabView } from 'primereact/tabview';
import { useToast } from '@/context/ToastContext';
import {
  generateExpression,
  generateConstraintMessage,
  improveField,
  type AiFieldRef,
} from '@/lib/api/form-engine';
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
        <i className="pi pi-arrow-circle-left" aria-hidden style={styles.emptyIcon} />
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
        <i className="pi pi-bars" aria-hidden style={styles.headerIcon} />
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
  const tAi = useTranslations('formEngine.editor.ai');
  const toast = useToast();
  const form = useFieldDetail(field);
  const { control, watch, formState } = form;
  const headerId = useId();
  const [aiBusy, setAiBusy] = useState<
    null | 'constraint' | 'relevant' | 'calculation' | 'message' | 'improve'
  >(null);

  // Re-emit the rebuilt leaf field on every valid change.
  const emit = useCallback(() => {
    if (!formState.isValid && Object.keys(formState.errors).length > 0) return;
    const draft = form.getValues();
    onChange(draftToLeaf(draft, field.uid));
  }, [form, formState.errors, formState.isValid, field.uid, onChange]);

  // --- Editor AI (REQ-7): per-field expression / message / improve ---
  const otherFields = useMemo<AiFieldRef[]>(
    () =>
      [...knownFields]
        .filter((k) => k !== field.key)
        .map((k) => ({ key: k, label: k, type: 'text' })),
    [knownFields, field.key],
  );
  const targetRef = useCallback(
    (): AiFieldRef => ({ key: field.key, label: field.label || field.key, type: field.type }),
    [field.key, field.label, field.type],
  );

  const handleAiExpression = useCallback(
    async (kind: 'constraint' | 'relevant' | 'calculation') => {
      const description = window.prompt(tAi('describeRule'));
      if (!description?.trim()) return;
      setAiBusy(kind);
      try {
        const res = await generateExpression({
          description: description.trim(),
          expressionType: kind,
          targetField: targetRef(),
          otherFields,
        });
        form.setValue(kind, res.expression, { shouldDirty: true, shouldValidate: true });
        toast.success(tAi('expressionReady'), res.explanation);
      } catch {
        toast.error(tAi('failed'));
      } finally {
        setAiBusy(null);
      }
    },
    [tAi, targetRef, otherFields, form, toast],
  );

  const handleGenerateMessage = useCallback(async () => {
    const constraint = form.getValues('constraint');
    if (!constraint?.trim()) {
      toast.warn(tAi('needConstraint'));
      return;
    }
    setAiBusy('message');
    try {
      const map = await generateConstraintMessage({
        constraint,
        field: targetRef(),
        languages,
      });
      form.setValue('constraintMessage', map, { shouldDirty: true, shouldValidate: true });
      toast.success(tAi('messageReady'));
    } catch {
      toast.error(tAi('failed'));
    } finally {
      setAiBusy(null);
    }
  }, [form, targetRef, languages, tAi, toast]);

  const handleImproveField = useCallback(async () => {
    const instruction = window.prompt(tAi('describeImprovement'));
    if (!instruction?.trim()) return;
    setAiBusy('improve');
    try {
      const res = await improveField({
        field: {
          ...targetRef(),
          relevant: field.validators?.relevant,
          constraint: field.validators?.constraint,
          calculation: field.calculation,
        },
        formFields: otherFields,
        messages: [{ role: 'user', content: instruction.trim() }],
        languages,
      });
      const p = res.patch ?? {};
      if (typeof p.constraint === 'string')
        form.setValue('constraint', p.constraint, { shouldDirty: true, shouldValidate: true });
      if (typeof p.relevant === 'string')
        form.setValue('relevant', p.relevant, { shouldDirty: true, shouldValidate: true });
      if (typeof p.calculation === 'string')
        form.setValue('calculation', p.calculation, { shouldDirty: true, shouldValidate: true });
      toast.info(tAi('improveReady'), res.message);
    } catch {
      toast.error(tAi('failed'));
    } finally {
      setAiBusy(null);
    }
  }, [tAi, targetRef, field.validators, field.calculation, otherFields, languages, form, toast]);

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
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id={headerId} style={styles.headerTitle}>
            {field.label || field.key}
          </h2>
          <span style={styles.headerKey}>{field.key}</span>
        </div>
        <Button
          type="button"
          icon="pi pi-sparkles"
          label={aiBusy === 'improve' ? tAi('working') : tAi('improveField')}
          size="small"
          outlined
          disabled={disabled || aiBusy === 'improve'}
          onClick={handleImproveField}
        />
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
                  onAiSuggest={() => handleAiExpression('constraint')}
                  aiSuggesting={aiBusy === 'constraint'}
                />
              )}
            />

            <Controller
              name="constraintMessage"
              control={control}
              render={({ field: f }) => (
                <div style={styles.body}>
                  <I18nLabelEditor
                    languages={languages}
                    captionKey="constraintMessage"
                    value={f.value}
                    disabled={disabled}
                    multiline
                    onChange={f.onChange}
                  />
                  <Button
                    type="button"
                    icon="pi pi-sparkles"
                    label={aiBusy === 'message' ? tAi('working') : tAi('generateMessage')}
                    size="small"
                    text
                    disabled={disabled || aiBusy === 'message'}
                    onClick={handleGenerateMessage}
                  />
                </div>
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
                  onAiSuggest={() => handleAiExpression('relevant')}
                  aiSuggesting={aiBusy === 'relevant'}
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
                    onAiSuggest={() => handleAiExpression('calculation')}
                    aiSuggesting={aiBusy === 'calculation'}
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

        <TabPanel header={t('tab.pdf')}>
          <div style={styles.body}>
            <ToggleRow label={t('pdfHiddenField')}>
              <Controller
                name="pdfHidden"
                control={control}
                render={({ field: f }) => (
                  <InputSwitch
                    checked={f.value}
                    onChange={(e) => f.onChange(e.value)}
                    disabled={disabled}
                    aria-label={t('pdfHiddenField')}
                  />
                )}
              />
            </ToggleRow>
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
    alignItems: 'center',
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
