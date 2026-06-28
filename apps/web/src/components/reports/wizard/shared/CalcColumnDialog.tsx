'use client';
// [WIZ-EPIC]
import type React from 'react';
import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import type { WizardColumn } from '../wizard.types';
import { evaluateCalc } from './calc-eval';

// ── Constants ─────────────────────────────────────────────────────────────────

const TYPE_OPTIONS = [
  { labelKey: 'typeNumber',   value: 'number',   icon: '🔢' },
  { labelKey: 'typeCurrency', value: 'currency', icon: '💰' },
  { labelKey: 'typeText',     value: 'text',     icon: '📝' },
  { labelKey: 'typeDate',     value: 'date',     icon: '📅' },
];

const CURRENCY_OPTIONS = [
  { labelKey: 'currencyUSD', value: 'USD' },
  { labelKey: 'currencyEUR', value: 'EUR' },
  { labelKey: 'currencyARS', value: 'ARS' },
  { labelKey: 'currencyBRL', value: 'BRL' },
  { labelKey: 'currencyGBP', value: 'GBP' },
  { labelKey: 'currencyMXN', value: 'MXN' },
  { labelKey: 'currencyCLP', value: 'CLP' },
  { labelKey: 'currencyCOP', value: 'COP' },
  { labelKey: 'currencyPEN', value: 'PEN' },
];

type OpKind = 'binary' | 'unary' | 'unary-param' | 'unary-two-param' | 'condition';

interface OperatorDef {
  labelKey: string;
  value: string;
  kind: OpKind;
  paramLabelKey?: string;
  param2LabelKey?: string;
  param3LabelKey?: string;
  defaultParam?: string;
  defaultParam2?: string;
  defaultParam3?: string;
  types: Array<WizardColumn['type']>;
  toExpr: (fieldA: string, fieldB: string, param: string, param2: string, param3: string) => string;
}

// Auto-quote: returns the value as a JS literal (string or number)
function autoQ(v: string): string {
  if (v.trim() === '') return '""';
  return !Number.isNaN(Number(v)) ? v : `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

const OPERATOR_DEFS: OperatorDef[] = [
  // ─── Number / Currency ──────────────────────────────────────────────────────
  { labelKey: 'opAdd',         value: '+',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} + {{${b}}}` },
  { labelKey: 'opSubtract',    value: '-',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} - {{${b}}}` },
  { labelKey: 'opMultiply',    value: '*',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} * {{${b}}}` },
  { labelKey: 'opDivide',      value: '/',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} / {{${b}}}` },
  { labelKey: 'opPower',       value: '**',    kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} ** {{${b}}}` },
  { labelKey: 'opModulo',      value: '%',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} % {{${b}}}` },
  { labelKey: 'opMax',         value: 'max',   kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `Math.max({{${a}}}, {{${b}}})` },
  { labelKey: 'opMin',         value: 'min',   kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `Math.min({{${a}}}, {{${b}}})` },
  { labelKey: 'opAbs',         value: 'abs',   kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.abs({{${a}}})` },
  { labelKey: 'opRound',       value: 'round', kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.round({{${a}}})` },
  { labelKey: 'opFloor',       value: 'floor', kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.floor({{${a}}})` },
  { labelKey: 'opCeil',        value: 'ceil',  kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.ceil({{${a}}})` },
  { labelKey: 'opSqrt',        value: 'sqrt',  kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.sqrt({{${a}}})` },
  { labelKey: 'opLog',         value: 'log',   kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.log({{${a}}})` },
  // ─── Text ───────────────────────────────────────────────────────────────────
  { labelKey: 'opConcat',      value: 'concat',  kind: 'binary',          types: ['text'],
    toExpr: (a, b) => `{{${a}}} + " " + {{${b}}}` },
  { labelKey: 'opFirstN',      value: 'first_n', kind: 'unary-param',     types: ['text'],
    paramLabelKey: 'paramNChars', defaultParam: '5',
    toExpr: (a, _b, p) => `{{${a}}}.slice(0, ${p || 5})` },
  { labelKey: 'opLastN',       value: 'last_n',  kind: 'unary-param',     types: ['text'],
    paramLabelKey: 'paramNChars', defaultParam: '5',
    toExpr: (a, _b, p) => `{{${a}}}.slice(-${p || 5})` },
  { labelKey: 'opBefore',      value: 'before',  kind: 'unary-param',     types: ['text'],
    paramLabelKey: 'paramSeparator', defaultParam: '-',
    toExpr: (a, _b, p) => `{{${a}}}.split("${p || '-'}")[0]` },
  { labelKey: 'opAfter',       value: 'after',   kind: 'unary-param',     types: ['text'],
    paramLabelKey: 'paramSeparator', defaultParam: '-',
    toExpr: (a, _b, p) => { const s = p || '-'; return `{{${a}}}.split("${s}").slice(1).join("${s}")`; } },
  { labelKey: 'opReplace',     value: 'replace', kind: 'unary-two-param', types: ['text'],
    paramLabelKey: 'paramSearch', defaultParam: '', param2LabelKey: 'paramWith', defaultParam2: '',
    toExpr: (a, _b, p, p2) => `{{${a}}}.replace("${p || ''}", "${p2 || ''}")` },
  { labelKey: 'opUpper',       value: 'upper',   kind: 'unary',           types: ['text'],
    toExpr: (a) => `{{${a}}}.toUpperCase()` },
  { labelKey: 'opLower',       value: 'lower',   kind: 'unary',           types: ['text'],
    toExpr: (a) => `{{${a}}}.toLowerCase()` },
  { labelKey: 'opTrim',        value: 'trim',    kind: 'unary',           types: ['text'],
    toExpr: (a) => `{{${a}}}.trim()` },
  { labelKey: 'opLength',      value: 'length',  kind: 'unary',           types: ['text'],
    toExpr: (a) => `{{${a}}}.length` },
  // ─── Date ───────────────────────────────────────────────────────────────────
  { labelKey: 'opYear',        value: 'year',      kind: 'unary',  types: ['date'],
    toExpr: (a) => `new Date({{${a}}}).getFullYear()` },
  { labelKey: 'opMonth',       value: 'month',     kind: 'unary',  types: ['date'],
    toExpr: (a) => `new Date({{${a}}}).getMonth() + 1` },
  { labelKey: 'opDay',         value: 'day',       kind: 'unary',  types: ['date'],
    toExpr: (a) => `new Date({{${a}}}).getDate()` },
  { labelKey: 'opDaysDiff',    value: 'days_diff', kind: 'binary', types: ['date'],
    toExpr: (a, b) => `Math.round((new Date({{${b}}}) - new Date({{${a}}})) / 86400000)` },
  { labelKey: 'opAge',         value: 'age',       kind: 'unary',  types: ['date'],
    toExpr: (a) => `Math.floor((Date.now() - new Date({{${a}}})) / 31536000000)` },
  // ─── Condiciones (todos los tipos) ─────────────────────────────────────────
  { labelKey: 'opCondEq',      value: 'cond_eq',  kind: 'condition',
    types: ['number', 'currency', 'text', 'date'],
    paramLabelKey: 'paramEqualTo', defaultParam: '',
    param2LabelKey: 'paramThen', defaultParam2: '',
    param3LabelKey: 'paramElse', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} == ${autoQ(p)} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { labelKey: 'opCondNeq',     value: 'cond_neq', kind: 'condition',
    types: ['number', 'currency', 'text', 'date'],
    paramLabelKey: 'paramNotEqualTo', defaultParam: '',
    param2LabelKey: 'paramThen', defaultParam2: '',
    param3LabelKey: 'paramElse', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} != ${autoQ(p)} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { labelKey: 'opCondGt',      value: 'cond_gt',  kind: 'condition',
    types: ['number', 'currency'],
    paramLabelKey: 'paramGreaterThan', defaultParam: '0',
    param2LabelKey: 'paramThen', defaultParam2: '',
    param3LabelKey: 'paramElse', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} > ${p || 0} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { labelKey: 'opCondLt',      value: 'cond_lt',  kind: 'condition',
    types: ['number', 'currency'],
    paramLabelKey: 'paramLessThan', defaultParam: '0',
    param2LabelKey: 'paramThen', defaultParam2: '',
    param3LabelKey: 'paramElse', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} < ${p || 0} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { labelKey: 'opCondGte',     value: 'cond_gte', kind: 'condition',
    types: ['number', 'currency'],
    paramLabelKey: 'paramGreaterOrEqual', defaultParam: '0',
    param2LabelKey: 'paramThen', defaultParam2: '',
    param3LabelKey: 'paramElse', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} >= ${p || 0} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { labelKey: 'opCondLte',     value: 'cond_lte', kind: 'condition',
    types: ['number', 'currency'],
    paramLabelKey: 'paramLessOrEqual', defaultParam: '0',
    param2LabelKey: 'paramThen', defaultParam2: '',
    param3LabelKey: 'paramElse', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} <= ${p || 0} ? ${autoQ(p2)} : ${autoQ(p3)}` },
];

type ExprTab = 'formula' | 'natural' | 'assisted';

interface ColumnInfo {
  key: string;
  label: string;
  type: string;
}

// ── Autocomplete popup ────────────────────────────────────────────────────────

function AutocompletePopup({
  items,
  position,
  activeIndex,
  onSelect,
}: {
  items: ColumnInfo[];
  position: { top: number; left: number };
  activeIndex: number;
  onSelect: (col: ColumnInfo) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    active?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (items.length === 0) return null;

  const typeIcon = (t: string) =>
    t === 'number' ? '🔢' : t === 'currency' ? '💰' : t === 'date' ? '📅' : t === 'boolean' ? '✓' : '📝';

  return (
    <div
      style={{
        position: 'absolute',
        top: position.top,
        left: position.left,
        zIndex: 9999,
        background: '#fff',
        border: '1px solid #e5e7eb',
        borderRadius: 8,
        boxShadow: '0 8px 24px rgba(0,0,0,0.12), 0 2px 6px rgba(0,0,0,0.06)',
        maxHeight: 180,
        overflowY: 'auto',
        minWidth: 200,
        padding: 4,
      }}
      ref={listRef}
    >
      {items.map((col, idx) => (
        <div
          key={col.key}
          onMouseDown={(e) => { e.preventDefault(); onSelect(col); }}
          style={{
            padding: '6px 10px',
            fontSize: 12,
            cursor: 'pointer',
            borderRadius: 5,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: idx === activeIndex ? '#eff6ff' : 'transparent',
            color: idx === activeIndex ? '#1d4ed8' : '#374151',
            transition: 'background 0.1s',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = '#eff6ff'; }}
          onMouseLeave={(e) => { if (idx !== activeIndex) e.currentTarget.style.background = 'transparent'; }}
        >
          <span style={{ fontSize: 13 }}>{typeIcon(col.type)}</span>
          <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{col.key}</span>
          {col.label !== col.key && (
            <span style={{ color: '#9ca3af', fontSize: 11, marginLeft: 'auto' }}>{col.label}</span>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Formula Tab ───────────────────────────────────────────────────────────────

function FormulaTab({
  expr,
  onChange,
  columns,
}: {
  expr: string;
  onChange: (val: string) => void;
  columns: ColumnInfo[];
}) {
  const t = useTranslations('reports.wizard.calc');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [autocomplete, setAutocomplete] = useState<{
    open: boolean;
    filter: string;
    startPos: number;
    position: { top: number; left: number };
  }>({ open: false, filter: '', startPos: 0, position: { top: 0, left: 0 } });
  const [activeIndex, setActiveIndex] = useState(0);

  const filteredCols = useMemo(() => {
    if (!autocomplete.open) return [];
    const f = autocomplete.filter.toLowerCase();
    return columns.filter(
      (c) => c.key.toLowerCase().includes(f) || c.label.toLowerCase().includes(f),
    );
  }, [autocomplete.open, autocomplete.filter, columns]);

  // Compute caret position for popup placement
  const computePopupPosition = useCallback(() => {
    const ta = textareaRef.current;
    const wrapper = wrapperRef.current;
    if (!ta || !wrapper) return { top: 0, left: 0 };

    // Create a mirror div to measure caret position
    const mirror = document.createElement('div');
    const computed = window.getComputedStyle(ta);
    const props = [
      'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing',
      'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
      'wordWrap', 'whiteSpace', 'overflowWrap',
    ] as const;
    mirror.style.position = 'absolute';
    mirror.style.visibility = 'hidden';
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.wordWrap = 'break-word';
    mirror.style.width = `${ta.offsetWidth}px`;
    const mirrorStyle = mirror.style as unknown as Record<string, string>;
    for (const p of props) {
      mirrorStyle[p] = computed.getPropertyValue(p.replace(/([A-Z])/g, '-$1').toLowerCase());
    }

    const text = ta.value.substring(0, ta.selectionStart);
    mirror.textContent = text;
    const marker = document.createElement('span');
    marker.textContent = '|';
    mirror.appendChild(marker);
    document.body.appendChild(mirror);

    const markerRect = marker.getBoundingClientRect();
    const wrapperRect = wrapper.getBoundingClientRect();
    const taRect = ta.getBoundingClientRect();

    const top = markerRect.top - wrapperRect.top + ta.offsetTop - ta.scrollTop + 22;
    const left = markerRect.left - wrapperRect.left + ta.offsetLeft - ta.scrollLeft;

    document.body.removeChild(mirror);
    return { top: Math.min(top, taRect.height + 8), left: Math.min(left, taRect.width - 100) };
  }, []);

  const handleInput = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const val = e.target.value;
      onChange(val);

      const pos = e.target.selectionStart;
      // Look backwards from cursor for {{ pattern
      const before = val.substring(0, pos);
      const openIdx = before.lastIndexOf('{{');
      const closeIdx = before.lastIndexOf('}}');

      if (openIdx > -1 && openIdx > closeIdx) {
        // We're inside a {{ ... }} block — extract filter text
        const filterText = before.substring(openIdx + 2);
        // Don't autocomplete if filter contains spaces or operators
        if (!/[+\-*/() ]/.test(filterText)) {
          setAutocomplete({
            open: true,
            filter: filterText,
            startPos: openIdx,
            position: computePopupPosition(),
          });
          setActiveIndex(0);
          return;
        }
      }
      setAutocomplete((prev) => ({ ...prev, open: false }));
    },
    [onChange, computePopupPosition],
  );

  const insertColumn = useCallback(
    (col: ColumnInfo) => {
      const ta = textareaRef.current;
      if (!ta) return;

      const { startPos } = autocomplete;
      const before = expr.substring(0, startPos);
      const after = expr.substring(ta.selectionStart);
      const insertion = `{{${col.key}}}`;
      const newVal = before + insertion + after;
      onChange(newVal);
      setAutocomplete((prev) => ({ ...prev, open: false }));

      // Restore cursor
      requestAnimationFrame(() => {
        const cursorPos = before.length + insertion.length;
        ta.setSelectionRange(cursorPos, cursorPos);
        ta.focus();
      });
    },
    [autocomplete, expr, onChange],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!autocomplete.open || filteredCols.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, filteredCols.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const col = filteredCols[activeIndex];
        if (col) insertColumn(col);
      } else if (e.key === 'Escape') {
        setAutocomplete((prev) => ({ ...prev, open: false }));
      }
    },
    [autocomplete.open, filteredCols, activeIndex, insertColumn],
  );

  const insertChip = useCallback(
    (col: ColumnInfo) => {
      const ta = textareaRef.current;
      if (!ta) return;
      const pos = ta.selectionStart;
      const before = expr.substring(0, pos);
      const after = expr.substring(pos);
      const insertion = `{{${col.key}}}`;
      onChange(before + insertion + after);
      requestAnimationFrame(() => {
        const cursorPos = before.length + insertion.length;
        ta.setSelectionRange(cursorPos, cursorPos);
        ta.focus();
      });
    },
    [expr, onChange],
  );

  const typeIcon = (t: string) =>
    t === 'number' ? '🔢' : t === 'currency' ? '💰' : t === 'date' ? '📅' : t === 'boolean' ? '✓' : '📝';

  return (
    <div className="flex flex-col gap-3">
      {/* Expression textarea with autocomplete */}
      <div ref={wrapperRef} style={{ position: 'relative' }}>
        <textarea
          ref={textareaRef}
          value={expr}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            // Small delay to allow click on autocomplete item
            setTimeout(() => setAutocomplete((prev) => ({ ...prev, open: false })), 150);
          }}
          placeholder={`{{precio}} * {{cantidad}}   — ${t('formulaPlaceholderHint')}`}
          spellCheck={false}
          style={{
            width: '100%',
            minHeight: 80,
            fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
            fontSize: 13,
            lineHeight: 1.6,
            padding: '10px 12px',
            border: '1px solid #e5e7eb',
            borderRadius: 8,
            resize: 'vertical',
            outline: 'none',
            background: '#fafbfc',
            boxSizing: 'border-box',
            transition: 'border-color 0.15s',
            color: '#1f2937',
          }}
          onFocus={(e) => { e.target.style.borderColor = '#93c5fd'; }}
        />
        {autocomplete.open && filteredCols.length > 0 && (
          <AutocompletePopup
            items={filteredCols}
            position={autocomplete.position}
            activeIndex={activeIndex}
            onSelect={insertColumn}
          />
        )}
      </div>

      {/* Available field chips */}
      <div>
        <div style={{ fontSize: 10, fontWeight: 600, color: '#9ca3af', letterSpacing: '0.07em', textTransform: 'uppercase', marginBottom: 7 }}>
          {t('availableFields')}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {columns.map((col) => (
            <button
              key={col.key}
              type="button"
              onClick={() => insertChip(col)}
              title={t('insertFieldTooltip', { token: `{{${col.key}}}`, label: col.label })}
              style={{
                padding: '3px 9px',
                fontSize: 11,
                fontFamily: 'monospace',
                fontWeight: 500,
                background: '#f5f3ff',
                border: '1px solid #ddd6fe',
                borderRadius: 20,
                cursor: 'pointer',
                color: '#5b21b6',
                whiteSpace: 'nowrap',
                transition: 'all 0.13s ease',
                lineHeight: 1.6,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#ede9fe';
                e.currentTarget.style.borderColor = '#c4b5fd';
                e.currentTarget.style.color = '#4c1d95';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = '#f5f3ff';
                e.currentTarget.style.borderColor = '#ddd6fe';
                e.currentTarget.style.color = '#5b21b6';
              }}
            >
              {col.key}
            </button>
          ))}
        </div>
      </div>

      <p style={{ fontSize: 11, color: '#9ca3af', margin: 0 }}>
        {t.rich('supportedOperators', {
          code: (chunks) => (
            <code style={{ background: '#f3f4f6', padding: '1px 4px', borderRadius: 3 }}>{chunks}</code>
          ),
        })}
      </p>
    </div>
  );
}

// ── Natural Language Tab ──────────────────────────────────────────────────────

interface AiResult {
  expression: string;
  label: string;
  type: string;
  explanation: string;
}

function NaturalTab({
  columns,
  sampleData,
  onApply,
}: {
  columns: ColumnInfo[];
  sampleData: Record<string, unknown>[];
  onApply: (result: AiResult) => void;
}) {
  const t = useTranslations('reports.wizard.calc');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiResult | null>(null);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearError = useCallback(() => {
    if (errorTimer.current) { clearTimeout(errorTimer.current); errorTimer.current = null; }
    setError(null);
  }, []);

  // Short, friendly error that auto-dismisses after 5s (also cleared on re-type).
  const showError = useCallback((msg: string) => {
    if (errorTimer.current) clearTimeout(errorTimer.current);
    setError(msg);
    errorTimer.current = setTimeout(() => { setError(null); errorTimer.current = null; }, 5000);
  }, []);

  useEffect(() => () => { if (errorTimer.current) clearTimeout(errorTimer.current); }, []);

  async function generate() {
    if (!prompt.trim()) return;
    setLoading(true);
    clearError();
    setResult(null);
    try {
      const res = await fetch('/api/reports/wizard/ai-calc-expression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          columns: columns.map((c) => ({ key: c.key, label: c.label, type: c.type })),
          sampleData: sampleData.slice(0, 10),
        }),
      });
      if (!res.ok) {
        // Keep it short: a generic "invalid form" message, or a rate-limit hint.
        showError(res.status === 429 ? t('naturalRateLimited') : t('naturalInvalid'));
        return;
      }
      const data = await res.json() as AiResult;
      setResult(data);
    } catch {
      showError(t('naturalInvalid'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div style={{ position: 'relative' }}>
        <textarea
          value={prompt}
          onChange={(e) => { setPrompt(e.target.value); if (error) clearError(); }}
          placeholder={t('naturalPlaceholder')}
          spellCheck
          style={{
            width: '100%',
            minHeight: 80,
            fontSize: 13,
            lineHeight: 1.5,
            padding: '10px 12px',
            border: '1px solid #e5e7eb',
            borderRadius: 8,
            resize: 'vertical',
            outline: 'none',
            background: '#fafbfc',
            boxSizing: 'border-box',
            color: '#1f2937',
          }}
          onFocus={(e) => { e.target.style.borderColor = '#c4b5fd'; }}
          onBlur={(e) => { e.target.style.borderColor = '#e5e7eb'; }}
        />
      </div>

      <Button
        label={loading ? t('generating') : t('generateFormula')}
        icon={loading ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
        size="small"
        onClick={generate}
        disabled={!prompt.trim() || loading}
        style={{
          alignSelf: 'flex-start',
          fontSize: 12,
          background: 'linear-gradient(135deg, #7c3aed, #6366f1)',
          border: 'none',
        }}
      />

      {error && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: '#dc2626', padding: '8px 12px', background: '#fef2f2', borderRadius: 8 }}>
          <i className="pi pi-times-circle" style={{ fontSize: 14 }} />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div
          style={{
            border: '1px solid #c4b5fd',
            borderRadius: 10,
            background: 'linear-gradient(135deg, #faf5ff, #f5f3ff)',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <i className="pi pi-check-circle" style={{ color: '#7c3aed', fontSize: 16 }} />
            <span style={{ fontWeight: 700, fontSize: 13, color: '#4c1d95' }}>{t('formulaGenerated')}</span>
          </div>

          <div style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 13,
            color: '#059669',
            background: '#fff',
            padding: '8px 12px',
            borderRadius: 6,
            border: '1px solid #e5e7eb',
            wordBreak: 'break-all',
          }}>
            {result.expression}
          </div>

          <p style={{ fontSize: 12, color: '#6b7280', margin: 0, lineHeight: 1.5 }}>
            <strong>{t('explanationLabel')}</strong> {result.explanation}
          </p>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11, color: '#6b7280' }}>
            <span>{t('suggestedName')} <strong>{result.label}</strong></span>
            <span>•</span>
            <span>{t('typeLabel')} <strong>{result.type}</strong></span>
          </div>

          <Button
            label={t('useThisFormula')}
            icon="pi pi-check"
            size="small"
            className="p-button-outlined"
            onClick={() => onApply(result)}
            style={{ alignSelf: 'flex-start', fontSize: 12 }}
          />
        </div>
      )}

      {/* Column context hint */}
      <div style={{ fontSize: 11, color: '#9ca3af' }}>
        {t('aiKnowsColumns')}{' '}
        {columns.map((c) => c.label || c.key).join(', ')}
      </div>
    </div>
  );
}

// ── Assisted Tab ──────────────────────────────────────────────────────────────

interface AssistedOp {
  id: number;
  fieldA: string;
  operator: string;
  fieldB: string;
  param: string;
  param2: string;
  param3: string;
}

function AssistedTab({
  columns,
  resultType,
  onExprChange,
}: {
  columns: ColumnInfo[];
  resultType: WizardColumn['type'];
  onExprChange: (expr: string) => void;
}) {
  const t = useTranslations('reports.wizard.calc');
  const availableOps = useMemo(
    () => OPERATOR_DEFS.filter((d) => d.types.includes(resultType)),
    [resultType],
  );

  const firstDef = availableOps[0];

  const [ops, setOps] = useState<AssistedOp[]>([{
    id: 1,
    fieldA: columns[0]?.key ?? '',
    operator: firstDef?.value ?? '',
    fieldB: columns[1]?.key ?? '',
    param: firstDef?.defaultParam ?? '',
    param2: firstDef?.defaultParam2 ?? '',
    param3: firstDef?.defaultParam3 ?? '',
  }]);

  const fieldOptions = useMemo(
    () => columns.map((c) => ({ label: c.label || c.key, value: c.key })),
    [columns],
  );

  const operatorOptions = useMemo(
    () => availableOps.map((d) => ({ label: t(d.labelKey), value: d.value })),
    [availableOps, t],
  );

  const buildExpr = useCallback(
    (currentOps: AssistedOp[]) => {
      const parts = currentOps
        .filter((op) => op.fieldA && op.operator)
        .map((op) => {
          const def = OPERATOR_DEFS.find((d) => d.value === op.operator);
          return def ? def.toExpr(op.fieldA, op.fieldB, op.param, op.param2, op.param3) : '';
        })
        .filter(Boolean);
      if (parts.length === 0) { onExprChange(''); return; }
      onExprChange(parts.length > 1 ? parts.map((p) => `(${p})`).join(' + ') : (parts[0] ?? ''));
    },
    [onExprChange],
  );

  const updateOp = (id: number, patch: Partial<AssistedOp>) => {
    const updated = ops.map((op) => {
      if (op.id !== id) return op;
      const merged = { ...op, ...patch };
      if (patch.operator !== undefined) {
        const def = OPERATOR_DEFS.find((d) => d.value === patch.operator);
        merged.param = def?.defaultParam ?? '';
        merged.param2 = def?.defaultParam2 ?? '';
        merged.param3 = def?.defaultParam3 ?? '';
      }
      return merged;
    });
    setOps(updated);
    buildExpr(updated);
  };

  const addOp = () => {
    const def = availableOps[0];
    const newOp: AssistedOp = {
      id: Date.now(),
      fieldA: columns[0]?.key ?? '',
      operator: def?.value ?? '',
      fieldB: columns[1]?.key ?? '',
      param: def?.defaultParam ?? '',
      param2: def?.defaultParam2 ?? '',
      param3: def?.defaultParam3 ?? '',
    };
    const updated = [...ops, newOp];
    setOps(updated);
    buildExpr(updated);
  };

  const removeOp = (id: number) => {
    if (ops.length <= 1) return;
    const updated = ops.filter((op) => op.id !== id);
    setOps(updated);
    buildExpr(updated);
  };

  if (availableOps.length === 0) {
    return (
      <div style={{ padding: '12px 0', color: '#6b7280', fontSize: 13, textAlign: 'center' }}>
        {t.rich('assistedUnsupported', { strong: (chunks) => <strong>{chunks}</strong> })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {ops.map((op, idx) => {
        const def = OPERATOR_DEFS.find((d) => d.value === op.operator);
        const kind = def?.kind ?? 'binary';
        return (
          <div key={op.id}>
            {idx > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                <div style={{ flex: 1, height: 1, background: '#e5e7eb' }} />
                <span style={{ fontSize: 10, fontWeight: 700, color: '#9ca3af', padding: '0 6px' }}>+</span>
                <div style={{ flex: 1, height: 1, background: '#e5e7eb' }} />
              </div>
            )}
            <div style={{
              display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8,
              padding: '10px 12px', background: '#f9fafb', borderRadius: 8, border: '1px solid #e5e7eb',
            }}>
              {/* Campo A — always shown */}
              <Dropdown
                value={op.fieldA}
                options={fieldOptions}
                onChange={(e) => updateOp(op.id, { fieldA: e.value as string })}
                placeholder={t('fieldPlaceholder')}
                style={{ flex: '1 1 110px', minWidth: 90, height: 32, fontSize: 12 }}
                pt={{ input: { style: { height: 30, padding: '0 8px', fontSize: 12, textAlign: 'center' } } }}
              />

              {/* Operación */}
              <Dropdown
                value={op.operator}
                options={operatorOptions}
                onChange={(e) => updateOp(op.id, { operator: e.value as string })}
                style={{ flex: '0 0 170px', height: 32, fontSize: 12 }}
                pt={{ input: { style: { height: 30, padding: '0 8px', fontSize: 12, textAlign: 'center' } } }}
              />

              {/* Campo B — sólo operaciones binarias */}
              {kind === 'binary' && (
                <Dropdown
                  value={op.fieldB}
                  options={fieldOptions}
                  onChange={(e) => updateOp(op.id, { fieldB: e.value as string })}
                  placeholder={t('fieldBPlaceholder')}
                  style={{ flex: '1 1 110px', minWidth: 90, height: 32, fontSize: 12 }}
                  pt={{ input: { style: { height: 30, padding: '0 8px', fontSize: 12, textAlign: 'center' } } }}
                />
              )}

              {/* Parámetro 1 — unary-param / unary-two-param */}
              {(kind === 'unary-param' || kind === 'unary-two-param') && (
                <InputText
                  value={op.param}
                  onChange={(e) => updateOp(op.id, { param: e.target.value })}
                  placeholder={def?.paramLabelKey ? t(def.paramLabelKey) : t('paramValue')}
                  style={{ flex: '0 0 80px', height: 32, fontSize: 12 }}
                />
              )}

              {/* Parámetro 2 — unary-two-param */}
              {kind === 'unary-two-param' && (
                <InputText
                  value={op.param2}
                  onChange={(e) => updateOp(op.id, { param2: e.target.value })}
                  placeholder={def?.param2LabelKey ? t(def.param2LabelKey) : t('paramValue2')}
                  style={{ flex: '0 0 80px', height: 32, fontSize: 12 }}
                />
              )}

              {/* Condición: comparar con / entonces / sino */}
              {kind === 'condition' && (
                <>
                  <InputText
                    value={op.param}
                    onChange={(e) => updateOp(op.id, { param: e.target.value })}
                    placeholder={def?.paramLabelKey ? t(def.paramLabelKey) : t('paramValue')}
                    style={{ flex: '0 0 90px', height: 32, fontSize: 12 }}
                  />
                  <span style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, whiteSpace: 'nowrap' }}>→</span>
                  <InputText
                    value={op.param2}
                    onChange={(e) => updateOp(op.id, { param2: e.target.value })}
                    placeholder={def?.param2LabelKey ? t(def.param2LabelKey) : t('paramThen')}
                    style={{ flex: '1 1 80px', minWidth: 70, height: 32, fontSize: 12 }}
                  />
                  <span style={{ fontSize: 11, color: '#9ca3af', fontWeight: 600, whiteSpace: 'nowrap' }}>:</span>
                  <InputText
                    value={op.param3}
                    onChange={(e) => updateOp(op.id, { param3: e.target.value })}
                    placeholder={def?.param3LabelKey ? t(def.param3LabelKey) : t('paramElse')}
                    style={{ flex: '1 1 80px', minWidth: 70, height: 32, fontSize: 12 }}
                  />
                </>
              )}

              {ops.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeOp(op.id)}
                  style={{
                    border: 'none', background: 'none', cursor: 'pointer', color: '#9ca3af',
                    padding: 4, borderRadius: 4, display: 'flex', transition: 'color 0.15s',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = '#ef4444'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = '#9ca3af'; }}
                  title={t('removeOperation')}
                >
                  <i className="pi pi-times" style={{ fontSize: 11 }} />
                </button>
              )}
            </div>
          </div>
        );
      })}

      <Button
        label={t('addOperation')}
        text
        size="small"
        onClick={addOp}
        style={{ alignSelf: 'flex-start', fontSize: 12 }}
      />
    </div>
  );
}

// ── Live preview panel ────────────────────────────────────────────────────────

function ExpressionPreview({
  expression,
  sampleData,
  resultType,
  currencyCode,
}: {
  expression: string;
  sampleData: Record<string, unknown>[];
  resultType?: WizardColumn['type'];
  currencyCode?: string;
}) {
  const t = useTranslations('reports.wizard.calc');
  if (!expression.trim() || sampleData.length === 0) return null;

  const previewRows = sampleData.slice(0, 3);
  const results = previewRows.map((row) => evaluateCalc(expression, row));
  const allOk = results.every((r) => r.ok);

  return (
    <div
      style={{
        border: `1px solid ${allOk ? '#bbf7d0' : '#fecaca'}`,
        borderRadius: 8,
        background: allOk ? '#f0fdf4' : '#fef2f2',
        padding: '10px 14px',
        transition: 'all 0.2s',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <i
          className={`pi ${allOk ? 'pi-check-circle' : 'pi-exclamation-triangle'}`}
          style={{ fontSize: 13, color: allOk ? '#16a34a' : '#dc2626' }}
        />
        <span style={{ fontSize: 11, fontWeight: 600, color: allOk ? '#166534' : '#991b1b' }}>
          {allOk ? t('expressionValid') : t('expressionError')}
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {results.map((r, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span style={{ color: '#6b7280', fontWeight: 500, minWidth: 42 }}>{t('rowLabel', { n: i + 1 })}</span>
            {r.ok ? (
              <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#059669' }}>
                {typeof r.value === 'number' && resultType === 'currency'
                  ? new Intl.NumberFormat('es-AR', { style: 'currency', currency: currencyCode ?? 'USD' }).format(r.value)
                  : typeof r.value === 'number'
                    ? r.value.toLocaleString('es-AR', { maximumFractionDigits: 4 })
                    : String(r.value)}
              </span>
            ) : (
              <span style={{ fontSize: 11, color: '#dc2626', fontStyle: 'italic' }}>{r.error}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main CalcColumnDialog ─────────────────────────────────────────────────────

export interface CalcColumnDialogProps {
  open: boolean;
  columns: WizardColumn[];
  sampleData?: Record<string, unknown>[];
  /** When set, the dialog edits this existing calculated column (keeps its key). */
  editing?: WizardColumn | null;
  onConfirm: (col: WizardColumn) => void;
  onHide: () => void;
}

export function CalcColumnDialog({
  open,
  columns,
  sampleData = [],
  editing = null,
  onConfirm,
  onHide,
}: CalcColumnDialogProps) {
  const t = useTranslations('reports.wizard.calc');
  const [name, setName] = useState('');
  const [type, setType] = useState<WizardColumn['type']>('number');
  const [currency, setCurrency] = useState('USD');
  const [expr, setExpr] = useState('');
  const [tab, setTab] = useState<ExprTab>('formula');

  const availableCols: ColumnInfo[] = useMemo(
    () => columns.filter((c) => !c.isCalculated).map((c) => ({ key: c.key, label: c.label, type: c.type })),
    [columns],
  );

  const typeOptions = useMemo(
    () => TYPE_OPTIONS.map((o) => ({ label: t(o.labelKey), value: o.value, icon: o.icon })),
    [t],
  );
  const currencyOptions = useMemo(
    () => CURRENCY_OPTIONS.map((o) => ({ label: t(o.labelKey), value: o.value })),
    [t],
  );

  function reset() {
    setName('');
    setType('number');
    setCurrency('USD');
    setExpr('');
    setTab('formula');
  }

  // Seed the form when the dialog opens: from the column being edited, or empty
  // for a brand-new calculated column.
  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.label);
      setType(editing.type);
      setCurrency(editing.currencyCode ?? 'USD');
      setExpr(editing.expression ?? '');
      setTab('formula');
    } else {
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  function handleConfirm() {
    if (!name.trim() || !expr.trim()) return;
    onConfirm({
      // Keep the key when editing so the column is replaced in place, not duplicated.
      key: editing ? editing.key : `_calc_${Date.now()}`,
      label: name.trim(),
      type,
      ...(type === 'currency' ? { currencyCode: currency } : {}),
      visible: editing ? editing.visible : true,
      isCalculated: true,
      expression: expr.trim(),
    });
    reset();
    onHide();
  }

  function handleAiApply(result: AiResult) {
    setExpr(result.expression);
    if (!name.trim()) setName(result.label);
    const validTypes: WizardColumn['type'][] = ['number', 'currency', 'text', 'date'];
    if (validTypes.includes(result.type as WizardColumn['type'])) {
      setType(result.type as WizardColumn['type']);
    }
    setTab('formula'); // Switch to formula tab to show/edit the generated expression
  }

  const tabs: { key: ExprTab; label: string; icon: string }[] = [
    { key: 'formula',  label: t('tabFormula'),  icon: 'pi-code' },
    { key: 'natural',  label: t('tabNatural'),  icon: 'pi-sparkles' },
    { key: 'assisted', label: t('tabAssisted'), icon: 'pi-sliders-h' },
  ];

  const canSubmit = name.trim().length > 0 && expr.trim().length > 0;

  // ── Header ───────────────────────────────────────────────────────────────────
  const dialogHeader = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{
        width: 36, height: 36, borderRadius: 10, flexShrink: 0,
        background: 'linear-gradient(135deg, #ede9fe, #ddd6fe)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <i className="pi pi-calculator" style={{ fontSize: 16, color: '#6d28d9' }} />
      </div>
      <div>
        <div style={{ fontWeight: 700, fontSize: 15, color: '#111827', lineHeight: 1.3 }}>
          {t('dialogTitle')}
        </div>
        <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>
          {t('dialogSubtitle')}
        </div>
      </div>
    </div>
  );

  const fieldLabel = (text: string) => (
    <span style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', letterSpacing: '0.07em', textTransform: 'uppercase' }}>
      {text}
    </span>
  );

  return (
    <Dialog
      visible={open}
      onHide={() => { reset(); onHide(); }}
      header={dialogHeader}
      style={{ width: 600, maxWidth: '96vw', borderRadius: 12, overflow: 'hidden' }}
      modal
      draggable={false}
      resizable={false}
      pt={{
        root:    { style: { borderRadius: 12, boxShadow: '0 20px 50px rgba(0,0,0,0.18)', overflow: 'hidden' } },
        header:  { style: { padding: '18px 24px 12px', borderBottom: '1px solid #f3f4f6' } },
        content: { style: { padding: '20px 24px 0' } },
        footer:  { style: { display: 'none' } },
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>

        {/* ── Name + Type row ─────────────────────────────────────────────── */}
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {fieldLabel(t('columnNameLabel'))}
            <InputText
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('columnNamePlaceholder')}
              autoFocus
              style={{ width: '100%', height: 38, fontSize: 13, borderRadius: 8, borderColor: '#e2e8f0' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {fieldLabel(t('typeFieldLabel'))}
            <div style={{ display: 'flex', gap: 6 }}>
              <Dropdown
                value={type}
                options={typeOptions}
                onChange={(e) => setType(e.value as WizardColumn['type'])}
                style={{ width: 136, height: 38, fontSize: 12 }}
                pt={{ input: { style: { height: 36, padding: '0 10px', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' } } }}
              />
              {type === 'currency' && (
                <Dropdown
                  value={currency}
                  options={currencyOptions}
                  onChange={(e) => setCurrency(e.value as string)}
                  style={{ width: 154, height: 38, fontSize: 12 }}
                  pt={{ input: { style: { height: 36, padding: '0 10px', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' } } }}
                />
              )}
            </div>
          </div>
        </div>

        {/* ── Expression section ───────────────────────────────────────────── */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            {fieldLabel(t('expressionLabel'))}
            <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg,#ede9fe,transparent)' }} />
          </div>

          {/* Pill tab bar */}
          <div style={{
            display: 'flex', gap: 3,
            background: '#f1f5f9', borderRadius: 10, padding: 3,
            marginBottom: 14,
          }}>
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  style={{
                    flex: 1,
                    padding: '7px 8px',
                    fontSize: 11, fontWeight: active ? 600 : 400,
                    color: active
                      ? (t.key === 'natural' ? '#7c3aed' : '#4f46e5')
                      : '#64748b',
                    background: active ? '#fff' : 'transparent',
                    border: 'none', borderRadius: 8,
                    cursor: 'pointer',
                    boxShadow: active ? '0 1px 6px rgba(79,70,229,0.14)' : 'none',
                    transition: 'all 0.14s ease',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    gap: 5, whiteSpace: 'nowrap',
                  }}
                >
                  <i className={`pi ${t.icon}`} style={{ fontSize: 10 }} />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Tab content in a distinct card */}
          <div style={{
            background: '#fafbff',
            border: '1px solid #ede9fe',
            borderRadius: 10,
            padding: '14px 16px',
            minHeight: 110,
          }}>
            {tab === 'formula'  && <FormulaTab  expr={expr} onChange={setExpr} columns={availableCols} />}
            {tab === 'natural'  && <NaturalTab  columns={availableCols} sampleData={sampleData} onApply={handleAiApply} />}
            {tab === 'assisted' && <AssistedTab key={type} columns={availableCols} resultType={type} onExprChange={setExpr} />}
          </div>
        </div>

        {/* ── Live preview ─────────────────────────────────────────────────── */}
        {expr.trim() && sampleData.length > 0 && (
          <ExpressionPreview expression={expr} sampleData={sampleData} resultType={type} currencyCode={currency} />
        )}

        {/* ── Footer ───────────────────────────────────────────────────────── */}
        <div style={{
          display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10,
          padding: '14px 0 20px',
          borderTop: '1px solid #f1f5f9', marginTop: 2,
        }}>
          <button
            type="button"
            onClick={() => { reset(); onHide(); }}
            style={{
              padding: '9px 18px', fontSize: 13, fontWeight: 500,
              color: '#64748b', background: 'transparent',
              border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer',
              transition: 'all 0.13s',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = '#f8fafc'; e.currentTarget.style.borderColor = '#cbd5e1'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = '#e2e8f0'; }}
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={handleConfirm}
            style={{
              padding: '9px 22px', fontSize: 13, fontWeight: 600,
              color: '#fff',
              background: canSubmit
                ? 'linear-gradient(135deg, #4f46e5, #7c3aed)'
                : '#c4b5fd',
              border: 'none', borderRadius: 8,
              cursor: canSubmit ? 'pointer' : 'default',
              display: 'flex', alignItems: 'center', gap: 7,
              boxShadow: canSubmit ? '0 4px 14px rgba(79,70,229,0.35)' : 'none',
              transition: 'all 0.15s',
            }}
            onMouseEnter={(e) => { if (canSubmit) e.currentTarget.style.boxShadow = '0 6px 20px rgba(79,70,229,0.45)'; }}
            onMouseLeave={(e) => { if (canSubmit) e.currentTarget.style.boxShadow = '0 4px 14px rgba(79,70,229,0.35)'; }}
          >
            <i className="pi pi-plus" style={{ fontSize: 11 }} />
            {t('addColumn')}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
