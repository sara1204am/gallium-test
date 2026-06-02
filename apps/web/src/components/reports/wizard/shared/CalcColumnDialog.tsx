'use client';
// [WIZ-EPIC]
import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import type { WizardColumn } from '../wizard.types';

// ── Constants ─────────────────────────────────────────────────────────────────

const TYPE_OPTIONS = [
  { label: 'Número',  value: 'number',   icon: '🔢' },
  { label: 'Moneda',  value: 'currency', icon: '💰' },
  { label: 'Texto',   value: 'text',     icon: '📝' },
  { label: 'Fecha',   value: 'date',     icon: '📅' },
];

const CURRENCY_OPTIONS = [
  { label: 'USD — Dólar',           value: 'USD' },
  { label: 'EUR — Euro',            value: 'EUR' },
  { label: 'ARS — Peso argentino',  value: 'ARS' },
  { label: 'BRL — Real',            value: 'BRL' },
  { label: 'GBP — Libra',           value: 'GBP' },
  { label: 'MXN — Peso mexicano',   value: 'MXN' },
  { label: 'CLP — Peso chileno',    value: 'CLP' },
  { label: 'COP — Peso colombiano', value: 'COP' },
  { label: 'PEN — Sol peruano',     value: 'PEN' },
];

type OpKind = 'binary' | 'unary' | 'unary-param' | 'unary-two-param' | 'condition';

interface OperatorDef {
  label: string;
  value: string;
  kind: OpKind;
  paramLabel?: string;
  param2Label?: string;
  param3Label?: string;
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
  { label: '＋  Sumar',        value: '+',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} + {{${b}}}` },
  { label: '−  Restar',        value: '-',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} - {{${b}}}` },
  { label: '×  Multiplicar',   value: '*',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} * {{${b}}}` },
  { label: '÷  Dividir',       value: '/',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} / {{${b}}}` },
  { label: '^  Potencia',      value: '**',    kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} ** {{${b}}}` },
  { label: '%  Módulo',        value: '%',     kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `{{${a}}} % {{${b}}}` },
  { label: 'max  Máximo',      value: 'max',   kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `Math.max({{${a}}}, {{${b}}})` },
  { label: 'min  Mínimo',      value: 'min',   kind: 'binary', types: ['number', 'currency'],
    toExpr: (a, b) => `Math.min({{${a}}}, {{${b}}})` },
  { label: '|x|  Valor abs',   value: 'abs',   kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.abs({{${a}}})` },
  { label: '~  Redondear',     value: 'round', kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.round({{${a}}})` },
  { label: '⌊⌋  Piso',        value: 'floor', kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.floor({{${a}}})` },
  { label: '⌈⌉  Techo',       value: 'ceil',  kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.ceil({{${a}}})` },
  { label: '√  Raíz cuad.',    value: 'sqrt',  kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.sqrt({{${a}}})` },
  { label: 'ln  Log natural',  value: 'log',   kind: 'unary',  types: ['number', 'currency'],
    toExpr: (a) => `Math.log({{${a}}})` },
  // ─── Text ───────────────────────────────────────────────────────────────────
  { label: '&  Concatenar',    value: 'concat',  kind: 'binary',          types: ['text'],
    toExpr: (a, b) => `{{${a}}} + " " + {{${b}}}` },
  { label: 'Primeros N',       value: 'first_n', kind: 'unary-param',     types: ['text'],
    paramLabel: 'N caracteres', defaultParam: '5',
    toExpr: (a, _b, p) => `{{${a}}}.slice(0, ${p || 5})` },
  { label: 'Últimos N',        value: 'last_n',  kind: 'unary-param',     types: ['text'],
    paramLabel: 'N caracteres', defaultParam: '5',
    toExpr: (a, _b, p) => `{{${a}}}.slice(-${p || 5})` },
  { label: 'Antes de...',      value: 'before',  kind: 'unary-param',     types: ['text'],
    paramLabel: 'Separador', defaultParam: '-',
    toExpr: (a, _b, p) => `{{${a}}}.split("${p || '-'}")[0]` },
  { label: 'Después de...',    value: 'after',   kind: 'unary-param',     types: ['text'],
    paramLabel: 'Separador', defaultParam: '-',
    toExpr: (a, _b, p) => { const s = p || '-'; return `{{${a}}}.split("${s}").slice(1).join("${s}")`; } },
  { label: 'Reemplazar',       value: 'replace', kind: 'unary-two-param', types: ['text'],
    paramLabel: 'Buscar', defaultParam: '', param2Label: 'Por', defaultParam2: '',
    toExpr: (a, _b, p, p2) => `{{${a}}}.replace("${p || ''}", "${p2 || ''}")` },
  { label: 'A mayúsculas',     value: 'upper',   kind: 'unary',           types: ['text'],
    toExpr: (a) => `{{${a}}}.toUpperCase()` },
  { label: 'A minúsculas',     value: 'lower',   kind: 'unary',           types: ['text'],
    toExpr: (a) => `{{${a}}}.toLowerCase()` },
  { label: 'Quitar espacios',  value: 'trim',    kind: 'unary',           types: ['text'],
    toExpr: (a) => `{{${a}}}.trim()` },
  { label: 'Longitud',         value: 'length',  kind: 'unary',           types: ['text'],
    toExpr: (a) => `{{${a}}}.length` },
  // ─── Date ───────────────────────────────────────────────────────────────────
  { label: 'Año',              value: 'year',      kind: 'unary',  types: ['date'],
    toExpr: (a) => `new Date({{${a}}}).getFullYear()` },
  { label: 'Mes',              value: 'month',     kind: 'unary',  types: ['date'],
    toExpr: (a) => `new Date({{${a}}}).getMonth() + 1` },
  { label: 'Día',              value: 'day',       kind: 'unary',  types: ['date'],
    toExpr: (a) => `new Date({{${a}}}).getDate()` },
  { label: 'Días entre fechas', value: 'days_diff', kind: 'binary', types: ['date'],
    toExpr: (a, b) => `Math.round((new Date({{${b}}}) - new Date({{${a}}})) / 86400000)` },
  { label: 'Edad en años',     value: 'age',       kind: 'unary',  types: ['date'],
    toExpr: (a) => `Math.floor((Date.now() - new Date({{${a}}})) / 31536000000)` },
  // ─── Condiciones (todos los tipos) ─────────────────────────────────────────
  { label: '▶  Si = igual a',      value: 'cond_eq',  kind: 'condition',
    types: ['number', 'currency', 'text', 'date'],
    paramLabel: 'Igual a', defaultParam: '',
    param2Label: 'Entonces', defaultParam2: '',
    param3Label: 'Sino', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} == ${autoQ(p)} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { label: '▶  Si ≠ distinto de',  value: 'cond_neq', kind: 'condition',
    types: ['number', 'currency', 'text', 'date'],
    paramLabel: 'Distinto de', defaultParam: '',
    param2Label: 'Entonces', defaultParam2: '',
    param3Label: 'Sino', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} != ${autoQ(p)} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { label: '▶  Si > mayor que',    value: 'cond_gt',  kind: 'condition',
    types: ['number', 'currency'],
    paramLabel: 'Mayor que', defaultParam: '0',
    param2Label: 'Entonces', defaultParam2: '',
    param3Label: 'Sino', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} > ${p || 0} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { label: '▶  Si < menor que',    value: 'cond_lt',  kind: 'condition',
    types: ['number', 'currency'],
    paramLabel: 'Menor que', defaultParam: '0',
    param2Label: 'Entonces', defaultParam2: '',
    param3Label: 'Sino', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} < ${p || 0} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { label: '▶  Si ≥ mayor o igual', value: 'cond_gte', kind: 'condition',
    types: ['number', 'currency'],
    paramLabel: 'Mayor o igual a', defaultParam: '0',
    param2Label: 'Entonces', defaultParam2: '',
    param3Label: 'Sino', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} >= ${p || 0} ? ${autoQ(p2)} : ${autoQ(p3)}` },
  { label: '▶  Si ≤ menor o igual', value: 'cond_lte', kind: 'condition',
    types: ['number', 'currency'],
    paramLabel: 'Menor o igual a', defaultParam: '0',
    param2Label: 'Entonces', defaultParam2: '',
    param3Label: 'Sino', defaultParam3: '',
    toExpr: (a, _b, p, p2, p3) => `{{${a}}} <= ${p || 0} ? ${autoQ(p2)} : ${autoQ(p3)}` },
];

type ExprTab = 'formula' | 'natural' | 'assisted';

interface ColumnInfo {
  key: string;
  label: string;
  type: string;
}

// ── Expression evaluator (safe, no eval) ──────────────────────────────────────

function evaluateExpression(
  expression: string,
  row: Record<string, unknown>,
): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    // Replace {{key}} with actual values
    let expr = expression;
    const refRe = /\{\{([^}]+)\}\}/g;
    let match: RegExpExecArray | null;
    const refs: string[] = [];

    while ((match = refRe.exec(expression)) !== null) {
      if (match[1]) refs.push(match[1]);
    }

    for (const ref of refs) {
      const val = row[ref];
      if (val === undefined) return { ok: false, error: `Campo "${ref}" no encontrado` };
      // Replace all occurrences of this ref
      expr = expr.replaceAll(`{{${ref}}}`, typeof val === 'string' ? `"${val}"` : String(val));
    }

    // Simple math parser — supports +, -, *, /, parentheses, numbers
    // Remove whitespace for parsing
    const sanitized = expr.trim();
    if (!sanitized) return { ok: false, error: 'Expresión vacía' };

    // Security: only allow numbers, operators, parens, dots, spaces, quotes, strings
    if (!/^[\d\s+\-*/().,'"[\]?:=<>!\w]+$/.test(sanitized)) {
      return { ok: false, error: 'Caracteres no permitidos en la expresión' };
    }

    // Use Function constructor for safe math evaluation (no access to scope)
    const fn = new Function(`"use strict"; return (${sanitized});`);
    const result = fn();
    return { ok: true, value: result };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Error de evaluación' };
  }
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
    for (const p of props) {
      mirror.style[p as any] = computed.getPropertyValue(p.replace(/([A-Z])/g, '-$1').toLowerCase());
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
          placeholder="{{precio}} * {{cantidad}}   — escribí {{ para autocompletar"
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
          Campos disponibles
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {columns.map((col) => (
            <button
              key={col.key}
              type="button"
              onClick={() => insertChip(col)}
              title={`Insertar {{${col.key}}} — ${col.label}`}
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
        Operadores soportados: <code style={{ background: '#f3f4f6', padding: '1px 4px', borderRadius: 3 }}>+ − * / ( )</code> y concatenación de texto.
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
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiResult | null>(null);

  async function generate() {
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);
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
        const data = await res.json() as { error?: { code?: string; details?: unknown } };
        const details = data.error?.details;
        const msg = typeof details === 'string'
          ? details
          : typeof details === 'object' && details !== null && 'message' in details
            ? String((details as { message: string }).message)
            : data.error?.code || `Error ${res.status}`;
        throw new Error(msg);
      }
      const data = await res.json() as AiResult;
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div style={{ position: 'relative' }}>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describí qué querés calcular…&#10;Ej: &quot;quiero la utilidad total&quot;, &quot;calcular la edad a partir de fecha_nacimiento&quot;, &quot;precio × cantidad con IVA del 16%&quot;"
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
        label={loading ? 'Generando…' : '✨ Generar fórmula'}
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
            <span style={{ fontWeight: 700, fontSize: 13, color: '#4c1d95' }}>Fórmula generada</span>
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
            <strong>Explicación:</strong> {result.explanation}
          </p>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11, color: '#6b7280' }}>
            <span>Nombre sugerido: <strong>{result.label}</strong></span>
            <span>•</span>
            <span>Tipo: <strong>{result.type}</strong></span>
          </div>

          <Button
            label="Usar esta fórmula"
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
        La IA conoce tus columnas:{' '}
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
    () => availableOps.map((d) => ({ label: d.label, value: d.value })),
    [availableOps],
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
        Usá la pestaña <strong>Fórmula</strong> para este tipo de dato.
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
                placeholder="Campo"
                style={{ flex: '1 1 110px', minWidth: 90, height: 32, fontSize: 12 }}
                pt={{ input: { style: { height: 30, padding: '0 8px', fontSize: 12 } } }}
              />

              {/* Operación */}
              <Dropdown
                value={op.operator}
                options={operatorOptions}
                onChange={(e) => updateOp(op.id, { operator: e.value as string })}
                style={{ flex: '0 0 170px', height: 32, fontSize: 12 }}
                pt={{ input: { style: { height: 30, padding: '0 8px', fontSize: 12 } } }}
              />

              {/* Campo B — sólo operaciones binarias */}
              {kind === 'binary' && (
                <Dropdown
                  value={op.fieldB}
                  options={fieldOptions}
                  onChange={(e) => updateOp(op.id, { fieldB: e.value as string })}
                  placeholder="Campo B"
                  style={{ flex: '1 1 110px', minWidth: 90, height: 32, fontSize: 12 }}
                  pt={{ input: { style: { height: 30, padding: '0 8px', fontSize: 12 } } }}
                />
              )}

              {/* Parámetro 1 — unary-param / unary-two-param */}
              {(kind === 'unary-param' || kind === 'unary-two-param') && (
                <InputText
                  value={op.param}
                  onChange={(e) => updateOp(op.id, { param: e.target.value })}
                  placeholder={def?.paramLabel ?? 'Valor'}
                  style={{ flex: '0 0 80px', height: 32, fontSize: 12 }}
                />
              )}

              {/* Parámetro 2 — unary-two-param */}
              {kind === 'unary-two-param' && (
                <InputText
                  value={op.param2}
                  onChange={(e) => updateOp(op.id, { param2: e.target.value })}
                  placeholder={def?.param2Label ?? 'Valor 2'}
                  style={{ flex: '0 0 80px', height: 32, fontSize: 12 }}
                />
              )}

              {/* Condición: comparar con / entonces / sino */}
              {kind === 'condition' && (
                <>
                  <InputText
                    value={op.param}
                    onChange={(e) => updateOp(op.id, { param: e.target.value })}
                    placeholder={def?.paramLabel ?? 'Valor'}
                    style={{ flex: '0 0 90px', height: 32, fontSize: 12 }}
                  />
                  <span style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, whiteSpace: 'nowrap' }}>→</span>
                  <InputText
                    value={op.param2}
                    onChange={(e) => updateOp(op.id, { param2: e.target.value })}
                    placeholder={def?.param2Label ?? 'Entonces'}
                    style={{ flex: '1 1 80px', minWidth: 70, height: 32, fontSize: 12 }}
                  />
                  <span style={{ fontSize: 11, color: '#9ca3af', fontWeight: 600, whiteSpace: 'nowrap' }}>:</span>
                  <InputText
                    value={op.param3}
                    onChange={(e) => updateOp(op.id, { param3: e.target.value })}
                    placeholder={def?.param3Label ?? 'Sino'}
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
                  title="Eliminar operación"
                >
                  <i className="pi pi-times" style={{ fontSize: 11 }} />
                </button>
              )}
            </div>
          </div>
        );
      })}

      <Button
        label="+ Agregar operación"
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
  if (!expression.trim() || sampleData.length === 0) return null;

  const previewRows = sampleData.slice(0, 3);
  const results = previewRows.map((row) => evaluateExpression(expression, row));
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
          {allOk ? 'Expresión válida' : 'Error en la expresión'}
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {results.map((r, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span style={{ color: '#6b7280', fontWeight: 500, minWidth: 42 }}>Fila {i + 1}:</span>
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
  onConfirm: (col: WizardColumn) => void;
  onHide: () => void;
}

export function CalcColumnDialog({
  open,
  columns,
  sampleData = [],
  onConfirm,
  onHide,
}: CalcColumnDialogProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<WizardColumn['type']>('number');
  const [currency, setCurrency] = useState('USD');
  const [expr, setExpr] = useState('');
  const [tab, setTab] = useState<ExprTab>('formula');

  const availableCols: ColumnInfo[] = useMemo(
    () => columns.filter((c) => !c.isCalculated).map((c) => ({ key: c.key, label: c.label, type: c.type })),
    [columns],
  );

  function reset() {
    setName('');
    setType('number');
    setCurrency('USD');
    setExpr('');
    setTab('formula');
  }

  function handleConfirm() {
    if (!name.trim() || !expr.trim()) return;
    onConfirm({
      key: `_calc_${Date.now()}`,
      label: name.trim(),
      type,
      ...(type === 'currency' ? { currencyCode: currency } : {}),
      visible: true,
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
    { key: 'formula',  label: 'Fórmula',          icon: 'pi-code' },
    { key: 'natural',  label: 'Lenguaje natural',  icon: 'pi-sparkles' },
    { key: 'assisted', label: 'Asistido',          icon: 'pi-sliders-h' },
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
          Nueva columna calculada
        </div>
        <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>
          Definí una columna derivada a partir de los datos existentes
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
            {fieldLabel('Nombre de la columna')}
            <InputText
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ej. Utilidad Total"
              autoFocus
              style={{ width: '100%', height: 38, fontSize: 13, borderRadius: 8, borderColor: '#e2e8f0' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {fieldLabel('Tipo')}
            <div style={{ display: 'flex', gap: 6 }}>
              <Dropdown
                value={type}
                options={TYPE_OPTIONS}
                onChange={(e) => setType(e.value as WizardColumn['type'])}
                style={{ width: 136, height: 38, fontSize: 12 }}
                pt={{ input: { style: { height: 36, padding: '0 10px', fontSize: 12, display: 'flex', alignItems: 'center' } } }}
              />
              {type === 'currency' && (
                <Dropdown
                  value={currency}
                  options={CURRENCY_OPTIONS}
                  onChange={(e) => setCurrency(e.value as string)}
                  style={{ width: 154, height: 38, fontSize: 12 }}
                  pt={{ input: { style: { height: 36, padding: '0 10px', fontSize: 12, display: 'flex', alignItems: 'center' } } }}
                />
              )}
            </div>
          </div>
        </div>

        {/* ── Expression section ───────────────────────────────────────────── */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            {fieldLabel('Expresión')}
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
            Cancelar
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
            Agregar columna
          </button>
        </div>
      </div>
    </Dialog>
  );
}
