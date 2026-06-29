'use client';
import React from 'react';
import { useTranslations } from 'next-intl';
import { resolvePath, formatNumberValue, resolveConditionalColors, evalElementFormula, type CanvasElement, type ColorRule } from '@ga10/shared';
import { boundRow } from './binding';

interface NumberElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

// Numeric element: visually a text block, but its value (static `props.value` or a
// datasource binding) is parsed and formatted via the SHARED formatNumberValue so
// the canvas matches the generated PDF/DOCX exactly. Formatting props mirror the
// ones the engines read: decimals, thousandsSeparator, prefix, suffix, showSign.
export const NumberElement = React.memo(function NumberElement({ element, mode, mockData = {} }: NumberElementProps) {
  const t = useTranslations('reports.designer.elements');
  const s = element.style ?? {};
  const props = element.props as {
    value?: unknown;
    decimals?: number;
    thousandsSeparator?: boolean;
    prefix?: string;
    suffix?: string;
    showSign?: boolean;
  };

  // Value precedence (same as TextElement): formula > binding > static value.
  const row = boundRow(element, mockData);
  const dsId = (element.props as { datasourceId?: string }).datasourceId;
  const formulaRows = (dsId && Array.isArray(mockData[dsId]) ? mockData[dsId] : []) as Record<string, unknown>[];
  const rawValue = element.formula
    ? (mode === 'preview' ? (evalElementFormula(element.formula, formulaRows)?.value ?? null) : null)
    : element.binding ? resolvePath(element.binding, row) : props.value;

  const opts = {
    decimals: props.decimals,
    thousandsSeparator: props.thousandsSeparator,
    prefix: props.prefix,
    suffix: props.suffix,
    showSign: props.showSign,
  };

  // Conditional color (text + background): first matching rule per target wins.
  // `{{value}}` = the element's numeric value.
  const cond = resolveConditionalColors(element.props['colorRules'] as ColorRule[] | undefined, rawValue, row);

  const formatted = formatNumberValue(rawValue, opts);
  // In design mode a bound element with no data yet shows the field token so the
  // canvas isn't misleading (mirrors TextElement).
  const showPlaceholder = formatted === '';
  const placeholder = element.formula && mode === 'design'
    ? element.formula
    : element.binding && mode === 'design' ? `{{${element.binding}}}` : t('numberPlaceholder');

  return (
    <div
      style={{
        width: '100%', height: '100%',
        display: 'flex', alignItems: 'center',
        justifyContent:
          s.textAlign === 'center' ? 'center' : s.textAlign === 'right' ? 'flex-end' : 'flex-start',
        fontSize: s.fontSize ?? 12,
        fontWeight: s.fontWeight ?? 'normal',
        fontStyle: s.fontStyle ?? 'normal',
        color: cond.textColor ?? s.color ?? 'inherit',
        backgroundColor: cond.background ?? s.backgroundColor,
        padding: s.padding ?? 4,
        overflow: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      {showPlaceholder ? (
        <span style={{ color: 'var(--color-text-secondary, #9ca3af)', fontStyle: 'italic', fontSize: '0.9em' }}>
          {placeholder}
        </span>
      ) : (
        <span>{formatted}</span>
      )}
    </div>
  );
});
