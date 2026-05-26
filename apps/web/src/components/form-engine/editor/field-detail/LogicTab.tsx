'use client';

// Form Engine — Field Detail · Logic tab (visual condition builder).
//
// Authoring surface for the field's relevance (skip-logic) expression. The
// underlying storage is still `LeafField.validators.relevant` — an XLSForm
// `${ref} op value` expression joined by ` and `. The visual builder parses /
// emits that string; when the user types something the builder can't represent
// (functions, nested groups, OR-joins) the tab falls back to showing the raw
// `ExpressionInput` under an Advanced disclosure so authoring keeps working.
//
// The builder rows: [field key dropdown | operator | value input | remove btn].
// The footer renders the resulting raw expression as a read-only preview.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import type { AiFieldRef } from '@/lib/api/form-engine';
import type { LeafField } from '@ga10/shared';
import { ExpressionInput } from '../../ui/ExpressionInput';
import { AiExpressionButton } from './AiExpressionButton';
import { useFormEngineAiEnabled } from '../../hooks/useFormEngine';

/** A single visual builder row. */
interface BuilderRow {
  key: string;
  op: '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains';
  value: string;
}

export interface LogicTabProps {
  field: LeafField;
  /** Field keys an expression may reference. */
  knownKeys: string[];
  /** Other fields (key/label/type) for AI cross-field context. */
  otherFields: AiFieldRef[];
  readOnly: boolean;
  onChange: (next: LeafField) => void;
  onValidityChange: (valid: boolean) => void;
}

/**
 * Parse a simple `${k} op "v" [and ${k2} op "v2"]…` expression into builder
 * rows. Returns `null` when the expression is non-trivial (functions, OR,
 * grouping) so the UI can fall back to the raw editor.
 */
function parseSimpleConditions(expr: string | undefined): BuilderRow[] | null {
  if (!expr || !expr.trim()) return [];
  // Reject OR / paren / unbalanced quote patterns we don't model visually.
  if (/\bor\b/i.test(expr) || /\|\|/.test(expr) || /[()]/.test(expr)) return null;
  const parts = expr.split(/\s+(?:and|&&)\s+/i);
  const out: BuilderRow[] = [];
  for (const raw of parts) {
    const m = raw.match(
      /^\s*\$\{([^}]+)\}\s*(=|!=|>=|<=|>|<|contains)\s*(.+?)\s*$/i,
    );
    if (!m) return null;
    const mk = m[1];
    const mop = m[2];
    const mv = m[3];
    if (!mk || !mop || mv == null) return null;
    let v = mv.trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    out.push({ key: mk, op: mop.toLowerCase() as BuilderRow['op'], value: v });
  }
  return out;
}

/** Emit the canonical raw expression from the builder rows. */
function emitExpression(rows: BuilderRow[]): string {
  return rows
    .filter((r) => r.key)
    .map((r) => {
      // Quote the value unless it looks like a bare number / boolean / ref.
      const v = r.value;
      const isNumber = /^-?\d+(\.\d+)?$/.test(v);
      const isBool = v === 'true' || v === 'false';
      const isRef = /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/.test(v);
      const formatted = isNumber || isBool || isRef ? v : `'${v.replace(/'/g, "\\'")}'`;
      return `\${${r.key}} ${r.op} ${formatted}`;
    })
    .join(' and ');
}

export function LogicTab({
  field,
  knownKeys,
  otherFields,
  readOnly,
  onChange,
  onValidityChange,
}: LogicTabProps) {
  const t = useTranslations('formEngine.editor.logicTab');
  const tField = useTranslations('formEngine.editor');
  const aiEnabled = useFormEngineAiEnabled();

  const rawExpression = field.validators?.relevant ?? '';
  const parsed = useMemo(() => parseSimpleConditions(rawExpression), [rawExpression]);
  const isAdvanced = parsed === null;
  const rows: BuilderRow[] = parsed ?? [];

  const [showAdvanced, setShowAdvanced] = useState(isAdvanced);

  const knownKeyOptions = useMemo(
    () =>
      knownKeys
        .filter((k) => k !== field.key)
        .map((k) => ({ value: k, label: k })),
    [knownKeys, field.key],
  );

  const setRelevant = (next: string) => {
    onChange({
      ...field,
      validators: {
        ...field.validators,
        relevant: next || undefined,
      },
    });
  };

  const setRows = (nextRows: BuilderRow[]) => {
    setRelevant(emitExpression(nextRows));
  };

  const updateRow = (idx: number, patch: Partial<BuilderRow>) => {
    const next = rows.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    setRows(next);
  };

  const removeRow = (idx: number) => {
    setRows(rows.filter((_, i) => i !== idx));
  };

  /** No other fields exist → the visual builder can't seed a usable row. */
  const noOtherFields = knownKeyOptions.length === 0;

  const addRow = () => {
    if (noOtherFields) return;
    const fallbackKey = knownKeyOptions[0]?.value ?? '';
    setRows([...rows, { key: fallbackKey, op: '=', value: '' }]);
  };

  const opOptions: Array<{ value: BuilderRow['op']; label: string }> = [
    { value: '=', label: t('op.eq') },
    { value: '!=', label: t('op.neq') },
    { value: '>', label: t('op.gt') },
    { value: '>=', label: t('op.gte') },
    { value: '<', label: t('op.lt') },
    { value: '<=', label: t('op.lte') },
    { value: 'contains', label: t('op.contains') },
  ];

  return (
    <div className="fe-ed-logic">
      <div className="fe-ed-logic-banner">
        <i className="pi pi-sitemap" aria-hidden />
        <span>{t('info')}</span>
      </div>

      {isAdvanced ? (
        <div className="fe-ed-logic-fallback">
          <p className="fe-ed-field-hint">{t('fallback')}</p>
          <ExpressionInput
            value={rawExpression}
            onChange={setRelevant}
            knownKeys={knownKeys}
            placeholder={tField('exprPlaceholder')}
            disabled={readOnly}
            aiSlot={
              aiEnabled ? (
                <AiExpressionButton
                  expressionType="relevant"
                  targetField={{
                    key: field.key,
                    label: field.label || field.key,
                    type: field.type,
                  }}
                  otherFields={otherFields}
                  disabled={readOnly}
                  onApply={(expr) => setRelevant(expr)}
                />
              ) : undefined
            }
            aria-label={tField('relevantLabel')}
            onValidityChange={onValidityChange}
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="fe-ed-logic-empty">
          <i className="pi pi-eye" aria-hidden />
          <span className="fe-ed-logic-empty-text">{t('always')}</span>
          <Button
            type="button"
            icon="pi pi-plus"
            label={t('addCondition')}
            text
            size="small"
            disabled={readOnly || noOtherFields}
            onClick={addRow}
            title={noOtherFields ? t('noOtherFieldsHint') : undefined}
          />
          {noOtherFields && (
            <p className="fe-ed-logic-empty-hint">{t('noOtherFieldsHint')}</p>
          )}
        </div>
      ) : (
        <div className="fe-ed-logic-card">
          {rows.map((r, i) => (
            <div key={i} className="fe-ed-logic-row">
              <span className="fe-ed-logic-conj">
                {i === 0 ? t('when') : t('and')}
              </span>
              <Dropdown
                value={r.key}
                options={knownKeyOptions}
                onChange={(e) => updateRow(i, { key: String(e.value) })}
                placeholder={t('fieldKey')}
                disabled={readOnly}
                className="fe-ed-logic-key"
              />
              <Dropdown
                value={r.op}
                options={opOptions}
                onChange={(e) => updateRow(i, { op: e.value as BuilderRow['op'] })}
                disabled={readOnly}
                className="fe-ed-logic-op"
              />
              <InputText
                value={r.value}
                onChange={(e) => updateRow(i, { value: e.target.value })}
                placeholder={t('value')}
                disabled={readOnly}
                className="fe-ed-logic-value"
              />
              <Button
                type="button"
                icon="pi pi-trash"
                rounded
                text
                size="small"
                severity="danger"
                aria-label={t('remove')}
                disabled={readOnly}
                onClick={() => removeRow(i)}
              />
            </div>
          ))}
          <Button
            type="button"
            icon="pi pi-plus"
            label={t('addAnother')}
            text
            size="small"
            disabled={readOnly}
            onClick={addRow}
            className="fe-ed-logic-add"
          />
        </div>
      )}

      {!isAdvanced && (
        <div className="fe-ed-logic-preview">
          <i className="pi pi-code" aria-hidden />
          <span className="fe-ed-logic-preview-expr" title={rawExpression || ''}>
            {rawExpression || t('alwaysShownExpr')}
          </span>
          <Button
            type="button"
            label={t('advanced')}
            size="small"
            text
            disabled={readOnly}
            onClick={() => setShowAdvanced((s) => !s)}
          />
        </div>
      )}

      {!isAdvanced && showAdvanced && (
        <div className="fe-ed-logic-advanced">
          <span className="fe-ed-field-label">{t('rawPreview')}</span>
          <ExpressionInput
            value={rawExpression}
            onChange={setRelevant}
            knownKeys={knownKeys}
            placeholder={tField('exprPlaceholder')}
            disabled={readOnly}
            aiSlot={
              aiEnabled ? (
                <AiExpressionButton
                  expressionType="relevant"
                  targetField={{
                    key: field.key,
                    label: field.label || field.key,
                    type: field.type,
                  }}
                  otherFields={otherFields}
                  disabled={readOnly}
                  onApply={(expr) => setRelevant(expr)}
                />
              ) : undefined
            }
            aria-label={tField('relevantLabel')}
            onValidityChange={onValidityChange}
          />
        </div>
      )}
    </div>
  );
}
