'use client';

// Report Designer — expression builder (RD-2).
//
// Builds a whitelisted `Expression` (SD-2): an aggregate (`sum/avg/count/min/
// max` over a data source's rows), a field reference, or a variable reference.
// No general expression language, no `eval`. Used by the variable editor and
// any element property that takes an expression.

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';

import type {
  AggregateExpression,
  ColumnMeta,
  Expression,
  ExpressionFunction,
  FieldRefExpression,
  Variable,
  VariableRefExpression,
} from '@ga10/shared';

import type { InspectorDataSource } from '../elements/types';
import {
  EXPRESSION_FUNCTIONS,
  EXPRESSION_KINDS,
  aggregateNeedsColumn,
  defaultExpression,
  describeExpression,
  validateExpression,
  type ExpressionKind,
} from './expression-helpers';

/** Props for {@link ExpressionBuilder}. */
export interface ExpressionBuilderProps {
  /** The current expression. */
  value: Expression;
  /** Persist a changed expression. */
  onChange: (expr: Expression) => void;
  /** Data sources available on the canvas. */
  dataSources: InspectorDataSource[];
  /** Canvas-level computed variables (for `variable`-kind refs). */
  variables: Variable[];
  /** Optional id prefix. */
  idPrefix?: string;
}

interface Option<V extends string> {
  label: string;
  value: V;
}

export function ExpressionBuilder({
  value,
  onChange,
  dataSources,
  variables,
  idPrefix = 'rd-expr',
}: ExpressionBuilderProps): React.JSX.Element {
  const tExpr = useTranslations('reportDesigner.expression');

  const dataSourceIds = useMemo(
    () => dataSources.map((ds) => ds.id),
    [dataSources],
  );
  const columnsByDataSource = useMemo(() => {
    const map: Record<string, ColumnMeta[]> = {};
    for (const ds of dataSources) map[ds.id] = ds.columns;
    return map;
  }, [dataSources]);

  const kindOptions: Option<ExpressionKind>[] = EXPRESSION_KINDS.map((k) => ({
    label: tExpr(`kind_${k}`),
    value: k,
  }));

  function handleKindChange(kind: ExpressionKind): void {
    if (kind === value.kind) return;
    onChange(defaultExpression(kind, { dataSourceIds, variables }));
  }

  const validationKey = validateExpression(value, {
    columnsByDataSource,
    variableNames: variables.map((v) => v.name),
  });

  return (
    <div className="ga10-rd-expression-builder flex flex-col gap-2">
      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor={`${idPrefix}-kind`}
      >
        {tExpr('kind')}
        <Dropdown
          inputId={`${idPrefix}-kind`}
          value={value.kind}
          options={kindOptions}
          onChange={(e) => handleKindChange(e.value as ExpressionKind)}
          className="w-full text-sm"
        />
      </label>

      {value.kind === 'aggregate' ? (
        <AggregateEditor
          value={value}
          onChange={onChange}
          dataSources={dataSources}
          idPrefix={idPrefix}
        />
      ) : null}

      {value.kind === 'field' ? (
        <FieldRefEditor
          value={value}
          onChange={onChange}
          dataSources={dataSources}
          idPrefix={idPrefix}
        />
      ) : null}

      {value.kind === 'variable' ? (
        <VariableRefEditor
          value={value}
          onChange={onChange}
          variables={variables}
          idPrefix={idPrefix}
        />
      ) : null}

      <div className="flex items-baseline gap-2">
        <span className="text-[11px] font-medium text-gray-400">
          {tExpr('preview_label')}
        </span>
        <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] text-gray-700">
          {describeExpression(value)}
        </code>
      </div>

      {validationKey ? (
        <p className="text-[11px] text-red-600" role="alert">
          {tExpr(validationKey)}
        </p>
      ) : null}
    </div>
  );
}

// ─── Aggregate sub-editor ────────────────────────────────────────────────────

interface AggregateEditorProps {
  value: AggregateExpression;
  onChange: (expr: Expression) => void;
  dataSources: InspectorDataSource[];
  idPrefix: string;
}

function AggregateEditor({
  value,
  onChange,
  dataSources,
  idPrefix,
}: AggregateEditorProps): React.JSX.Element {
  const t = useTranslations();
  const tExpr = useTranslations('reportDesigner.expression');

  const fnOptions: Option<ExpressionFunction>[] = EXPRESSION_FUNCTIONS.map(
    (fn) => ({ label: tExpr(`fn_${fn}`), value: fn }),
  );
  const dsOptions: Option<string>[] = dataSources.map((ds) => ({
    label: ds.queryKey,
    value: ds.id,
  }));

  const activeDs = dataSources.find((d) => d.id === value.dataSourceId);
  // sum/avg/min/max consume only numeric columns; count needs none.
  const columnOptions: Option<string>[] = (activeDs?.columns ?? [])
    .filter((c) => c.aggregatable)
    .map((c) => ({ label: safeTranslate(t, c.label), value: c.key }));

  const needsColumn = aggregateNeedsColumn(value.fn);

  return (
    <>
      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor={`${idPrefix}-fn`}
      >
        {tExpr('function')}
        <Dropdown
          inputId={`${idPrefix}-fn`}
          value={value.fn}
          options={fnOptions}
          onChange={(e) => {
            const fn = e.value as ExpressionFunction;
            // Switching to `count` drops the now-meaningless column.
            onChange(
              fn === 'count'
                ? { kind: 'aggregate', fn, dataSourceId: value.dataSourceId }
                : { ...value, fn },
            );
          }}
          className="w-full text-sm"
        />
      </label>

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor={`${idPrefix}-agg-ds`}
      >
        {tExpr('over_data_source')}
        <Dropdown
          inputId={`${idPrefix}-agg-ds`}
          value={value.dataSourceId}
          options={dsOptions}
          onChange={(e) =>
            onChange({
              ...value,
              dataSourceId: e.value as string,
              column: undefined,
            })
          }
          className="w-full text-sm"
        />
      </label>

      {needsColumn ? (
        <label
          className="flex flex-col gap-1 text-xs font-medium text-gray-600"
          htmlFor={`${idPrefix}-agg-col`}
        >
          {tExpr('aggregate_column')}
          <Dropdown
            inputId={`${idPrefix}-agg-col`}
            value={value.column ?? null}
            options={columnOptions}
            onChange={(e) =>
              onChange({ ...value, column: e.value as string })
            }
            placeholder={tExpr('column_placeholder')}
            className="w-full text-sm"
            emptyMessage={tExpr('no_numeric_columns')}
          />
        </label>
      ) : null}
    </>
  );
}

// ─── Field-ref sub-editor ────────────────────────────────────────────────────

interface FieldRefEditorProps {
  value: FieldRefExpression;
  onChange: (expr: Expression) => void;
  dataSources: InspectorDataSource[];
  idPrefix: string;
}

function FieldRefEditor({
  value,
  onChange,
  dataSources,
  idPrefix,
}: FieldRefEditorProps): React.JSX.Element {
  const t = useTranslations();
  const tExpr = useTranslations('reportDesigner.expression');

  const dsOptions: Option<string>[] = dataSources.map((ds) => ({
    label: ds.queryKey,
    value: ds.id,
  }));
  const activeDs = dataSources.find((d) => d.id === value.dataSourceId);
  const columnOptions: Option<string>[] = (activeDs?.columns ?? []).map(
    (c) => ({ label: safeTranslate(t, c.label), value: c.key }),
  );

  return (
    <>
      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor={`${idPrefix}-field-ds`}
      >
        {tExpr('data_source')}
        <Dropdown
          inputId={`${idPrefix}-field-ds`}
          value={value.dataSourceId}
          options={dsOptions}
          onChange={(e) =>
            onChange({
              ...value,
              dataSourceId: e.value as string,
              column: '',
            })
          }
          className="w-full text-sm"
        />
      </label>
      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor={`${idPrefix}-field-col`}
      >
        {tExpr('field_column')}
        <Dropdown
          inputId={`${idPrefix}-field-col`}
          value={value.column || null}
          options={columnOptions}
          onChange={(e) => onChange({ ...value, column: e.value as string })}
          placeholder={tExpr('column_placeholder')}
          className="w-full text-sm"
        />
      </label>
    </>
  );
}

// ─── Variable-ref sub-editor ─────────────────────────────────────────────────

interface VariableRefEditorProps {
  value: VariableRefExpression;
  onChange: (expr: Expression) => void;
  variables: Variable[];
  idPrefix: string;
}

function VariableRefEditor({
  value,
  onChange,
  variables,
  idPrefix,
}: VariableRefEditorProps): React.JSX.Element {
  const tExpr = useTranslations('reportDesigner.expression');

  const options: Option<string>[] = variables.map((v) => ({
    label: v.name,
    value: v.name,
  }));

  return (
    <label
      className="flex flex-col gap-1 text-xs font-medium text-gray-600"
      htmlFor={`${idPrefix}-varref`}
    >
      {tExpr('variable')}
      <Dropdown
        inputId={`${idPrefix}-varref`}
        value={value.variable || null}
        options={options}
        onChange={(e) => onChange({ ...value, variable: e.value as string })}
        placeholder={tExpr('variable_placeholder')}
        className="w-full text-sm"
        emptyMessage={tExpr('no_variables')}
      />
    </label>
  );
}

/** Translate a key, returning the key itself if next-intl cannot resolve it. */
function safeTranslate(
  t: ReturnType<typeof useTranslations>,
  key: string,
): string {
  if (!key) return '';
  try {
    return typeof t.has === 'function' && t.has(key) ? t(key) : key;
  } catch {
    return key;
  }
}
