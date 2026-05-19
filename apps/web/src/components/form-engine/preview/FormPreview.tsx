'use client';

/**
 * FormPreview — interactive web preview of a WorkbenchForm.
 * Renders all visible fields; evaluates relevant/constraint expressions
 * using the lightweight evaluator ported from fe-web-preview.js.
 * NOT a production runtime — used for in-workbench verification only.
 */

import { useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import type { WorkbenchForm, FieldElement, LeafField, SectionSentinel } from '@ga10/shared';

// ─── Expression evaluator (ported from fe-web-preview.js) ───────────────────

type TokenType = '(' | ')' | ',' | 'num' | 'str' | 'ref' | 'op';
interface Token { t: TokenType; v?: string | number }
type AstNode =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'ref'; v: string }
  | { k: 'un'; op: string; x: AstNode }
  | { k: 'bin'; op: string; l: AstNode; r: AstNode };

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = src.length;
  while (i < len) {
    const c = src.charAt(i);
    if (' \t\n\r'.includes(c)) { i++; continue; }
    if (c === '$' && src.charAt(i + 1) === '{') {
      const end = src.indexOf('}', i + 2);
      if (end < 0) throw new Error('Unclosed ${');
      tokens.push({ t: 'ref', v: src.slice(i + 2, end) });
      i = end + 1; continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < len && src.charAt(j) !== c) j++;
      tokens.push({ t: 'str', v: src.slice(i + 1, j) });
      i = j + 1; continue;
    }
    if ((c >= '0' && c <= '9') || (c === '.' && src.charAt(i + 1) >= '0' && src.charAt(i + 1) <= '9')) {
      let j = i + 1;
      while (j < len && ((src.charAt(j) >= '0' && src.charAt(j) <= '9') || src.charAt(j) === '.')) j++;
      tokens.push({ t: 'num', v: parseFloat(src.slice(i, j)) });
      i = j; continue;
    }
    if (c === '(' || c === ')') { tokens.push({ t: c as TokenType }); i++; continue; }
    if (c === '+' || c === '-' || c === '*') { tokens.push({ t: 'op', v: c }); i++; continue; }
    if (c === '=' && src[i + 1] === '=') { tokens.push({ t: 'op', v: '=' }); i += 2; continue; }
    if (c === '=') { tokens.push({ t: 'op', v: '=' }); i++; continue; }
    if (c === '!' && src.charAt(i + 1) === '=') { tokens.push({ t: 'op', v: '!=' }); i += 2; continue; }
    if (c === '<' && src.charAt(i + 1) === '=') { tokens.push({ t: 'op', v: '<=' }); i += 2; continue; }
    if (c === '>' && src.charAt(i + 1) === '=') { tokens.push({ t: 'op', v: '>=' }); i += 2; continue; }
    if (c === '<') { tokens.push({ t: 'op', v: '<' }); i++; continue; }
    if (c === '>') { tokens.push({ t: 'op', v: '>' }); i++; continue; }
    if (/[a-zA-Z_.]/.test(c)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_.]/.test(src.charAt(j))) j++;
      const word = src.slice(i, j);
      if (['and', 'or', 'not', 'div', 'mod'].includes(word)) tokens.push({ t: 'op', v: word });
      else if (word === 'true') tokens.push({ t: 'num', v: 1 });
      else if (word === 'false') tokens.push({ t: 'num', v: 0 });
      else tokens.push({ t: 'ref', v: word });
      i = j; continue;
    }
    i++; // skip unknown
  }
  return tokens;
}

function parseTokens(tokens: Token[]): AstNode {
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseOr(): AstNode {
    let l = parseAnd();
    while (peek()?.t === 'op' && peek()?.v === 'or') { consume(); const r = parseAnd(); l = { k: 'bin', op: 'or', l, r }; }
    return l;
  }
  function parseAnd(): AstNode {
    let l = parseNot();
    while (peek()?.t === 'op' && peek()?.v === 'and') { consume(); const r = parseNot(); l = { k: 'bin', op: 'and', l, r }; }
    return l;
  }
  function parseNot(): AstNode {
    if (peek()?.t === 'op' && peek()?.v === 'not') {
      consume();
      if (peek()?.t === '(') { consume(); const x = parseOr(); if (peek()?.t === ')') consume(); return { k: 'un', op: 'not', x }; }
      return { k: 'un', op: 'not', x: parseNot() };
    }
    return parseCmp();
  }
  function parseCmp(): AstNode {
    let l = parseAdd();
    while (peek()?.t === 'op' && ['=', '!=', '<', '<=', '>', '>='].includes(String(peek()?.v))) {
      const op = String(consume()?.v ?? ''); const r = parseAdd(); l = { k: 'bin', op, l, r };
    }
    return l;
  }
  function parseAdd(): AstNode {
    let l = parseMul();
    while (peek()?.t === 'op' && (peek()?.v === '+' || peek()?.v === '-')) {
      const op = String(consume()?.v ?? ''); const r = parseMul(); l = { k: 'bin', op, l, r };
    }
    return l;
  }
  function parseMul(): AstNode {
    let l = parseUnary();
    while (peek()?.t === 'op' && (peek()?.v === '*' || peek()?.v === 'div' || peek()?.v === 'mod')) {
      const op = String(consume()?.v ?? ''); const r = parseUnary(); l = { k: 'bin', op, l, r };
    }
    return l;
  }
  function parseUnary(): AstNode {
    if (peek()?.t === 'op' && peek()?.v === '-') { consume(); return { k: 'un', op: '-', x: parseUnary() }; }
    return parsePrimary();
  }
  function parsePrimary(): AstNode {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end');
    if (tok.t === '(') { consume(); const x = parseOr(); if (peek()?.t === ')') consume(); return x; }
    if (tok.t === 'num') { consume(); return { k: 'num', v: tok.v as number }; }
    if (tok.t === 'str') { consume(); return { k: 'str', v: tok.v as string }; }
    if (tok.t === 'ref') { consume(); return { k: 'ref', v: tok.v as string }; }
    throw new Error('Unexpected token');
  }
  return parseOr();
}

function toNum(v: unknown): number {
  if (v == null || v === '') return NaN;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return parseFloat(String(v));
}
function truthy(v: unknown): boolean {
  if (v == null || v === '') return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0 && !isNaN(v);
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

function evalNode(node: AstNode, values: Record<string, unknown>): unknown {
  switch (node.k) {
    case 'num': return node.v;
    case 'str': return node.v;
    case 'ref': return values[node.v] ?? '';
    case 'un':
      if (node.op === 'not') return !truthy(evalNode(node.x, values));
      if (node.op === '-') return -toNum(evalNode(node.x, values));
      return null;
    case 'bin': {
      const l = evalNode(node.l, values);
      const r = evalNode(node.r, values);
      switch (node.op) {
        case 'and': return truthy(l) && truthy(r);
        case 'or': return truthy(l) || truthy(r);
        case '=': return typeof l === 'number' || typeof r === 'number' ? toNum(l) === toNum(r) : String(l) === String(r);
        case '!=': return typeof l === 'number' || typeof r === 'number' ? toNum(l) !== toNum(r) : String(l) !== String(r);
        case '<': return toNum(l) < toNum(r);
        case '<=': return toNum(l) <= toNum(r);
        case '>': return toNum(l) > toNum(r);
        case '>=': return toNum(l) >= toNum(r);
        case '+': return typeof l === 'string' || typeof r === 'string' ? String(l) + String(r) : toNum(l) + toNum(r);
        case '-': return toNum(l) - toNum(r);
        case '*': return toNum(l) * toNum(r);
        case 'div': return toNum(l) / toNum(r);
        case 'mod': return toNum(l) % toNum(r);
      }
    }
  }
  return null;
}

function evalRelevant(expr: string | undefined, values: Record<string, unknown>): boolean {
  if (!expr?.trim()) return true;
  try { return truthy(evalNode(parseTokens(tokenize(expr)), values)); }
  catch { return true; }
}

function evalConstraint(expr: string | undefined, values: Record<string, unknown>, selfVal: unknown): boolean {
  if (!expr?.trim()) return true;
  try {
    const scope = { ...values, '.': selfVal, __self__: selfVal };
    const normalized = expr.replace(/(^|[^a-zA-Z0-9_.])\.(?![a-zA-Z0-9_])/g, '$1__self__');
    return truthy(evalNode(parseTokens(tokenize(normalized)), scope));
  } catch { return true; }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function pickLabel(label: unknown, lang: string): string {
  if (!label) return '';
  if (typeof label === 'string') return label;
  const map = label as Record<string, string>;
  return map[lang] ?? map.en ?? Object.values(map)[0] ?? '';
}

function isSentinel(el: FieldElement): el is SectionSentinel {
  // Runtime fields coming from XLSForm import may carry 'begin_section'/'end_section';
  // the canonical schema sentinel type is 'title'. Accept all three at runtime.
  const t = el.type as string;
  return t === 'title' || t === 'begin_section' || t === 'end_section';
}

type ChoiceList = Array<{ value: string; label: Record<string, string> | string }>;

function resolveOptions(
  field: LeafField & { choiceList?: string },
  choiceLists: Record<string, ChoiceList>,
): ChoiceList {
  const listName = field.choiceList;
  if (!listName) return [];
  return choiceLists[listName] ?? [];
}

// ─── Field renderer ───────────────────────────────────────────────────────────

interface FieldRendererProps {
  field: LeafField & { choiceList?: string };
  lang: string;
  value: unknown;
  error: string | undefined;
  choiceLists: Record<string, ChoiceList>;
  onChange: (v: unknown) => void;
}

function FieldRenderer({ field, lang, value, error, choiceLists, onChange }: FieldRendererProps) {
  const label = pickLabel(field.label, lang) || field.key;
  const hint = pickLabel((field as LeafField & { hint?: unknown }).hint, lang);
  const required = !!field.validators?.required;

  const baseClass = 'w-full rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]';

  let input: React.ReactNode = null;

  const ftype = field.type as string;
  if (ftype === 'text' || ftype === 'textarea') {
    input = ftype === 'textarea'
      ? <textarea rows={3} className={baseClass} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
      : <input type="text" className={baseClass} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
  } else if (ftype === 'number' || ftype === 'integer') {
    input = <input type="number" className={baseClass} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
  } else if (ftype === 'datetime') {
    input = <input type="datetime-local" className={baseClass} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
  } else if (ftype === 'checkbox') {
    return (
      <div className="flex items-center gap-2 py-1">
        <input type="checkbox" id={`fwp-${field.key}`} checked={!!value} onChange={(e) => onChange(e.target.checked)} className="accent-[var(--color-primary)] w-4 h-4" />
        <label htmlFor={`fwp-${field.key}`} className="text-sm">{label}{required && <span className="text-red-500 ms-0.5">*</span>}</label>
      </div>
    );
  } else if (ftype === 'select' || ftype === 'select_one' || ftype === 'multiselect' || ftype === 'select_multiple' || ftype === 'radio') {
    const opts = resolveOptions(field, choiceLists);
    const isMulti = ftype === 'multiselect' || ftype === 'select_multiple';
    if (isMulti) {
      const arr = Array.isArray(value) ? value as string[] : (typeof value === 'string' && value ? value.split(' ') : []);
      input = (
        <div className="flex flex-col gap-1 ps-1">
          {opts.map((o) => {
            const ov = String(o.value);
            const ol = pickLabel(o.label, lang) || ov;
            return (
              <label key={ov} className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={arr.includes(ov)}
                  onChange={(e) => {
                    const next = e.target.checked ? [...arr, ov] : arr.filter((x) => x !== ov);
                    onChange(next);
                  }}
                  className="accent-[var(--color-primary)] w-4 h-4"
                />
                {ol}
              </label>
            );
          })}
        </div>
      );
    } else {
      input = (
        <select className={baseClass} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          {opts.map((o) => {
            const ov = String(o.value);
            const ol = pickLabel(o.label, lang) || ov;
            return <option key={ov} value={ov}>{ol}</option>;
          })}
        </select>
      );
    }
  } else if (ftype === 'message') {
    return (
      <div className="rounded bg-blue-50 border border-blue-200 px-3 py-2 text-sm text-blue-700">
        {label}
      </div>
    );
  } else {
    // Generic text fallback
    input = <input type="text" className={baseClass} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} placeholder={`(${field.type})`} />;
  }

  return (
    <div className={`flex flex-col gap-1 ${error ? 'p-2 rounded border border-red-300 bg-red-50' : ''}`}>
      <label className="text-sm font-medium">
        {label}
        {required && <span className="text-red-500 ms-0.5">*</span>}
      </label>
      {hint && <p className="text-xs text-[var(--color-muted)]">{hint}</p>}
      {input}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export interface FormPreviewProps {
  form: WorkbenchForm;
  lang?: string;
  projectLanguages?: string[];
}

export function FormPreview({ form, lang: initialLang, projectLanguages = ['en'] }: FormPreviewProps) {
  const t = useTranslations('formEngine.preview');
  const [lang, setLang] = useState(initialLang ?? projectLanguages[0] ?? 'en');
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleChange = useCallback(
    (key: string, val: unknown, field: LeafField) => {
      setValues((prev) => ({ ...prev, [key]: val }));
      // Check constraint
      const constraint = field.validators?.constraint;
      if (!constraint) {
        setErrors((prev) => { const next = { ...prev }; delete next[key]; return next; });
        return;
      }
      const ok = evalConstraint(constraint, values, val);
      if (!ok) {
        const msg = pickLabel(field.validators?.constraintMessage, lang) || t('constraintViolated');
        setErrors((prev) => ({ ...prev, [key]: msg }));
      } else {
        setErrors((prev) => { const next = { ...prev }; delete next[key]; return next; });
      }
    },
    [values, lang, t],
  );

  const choiceLists = (form.choiceLists ?? {}) as Record<string, ChoiceList>;
  const fields = (form.fields ?? []) as FieldElement[];

  // Summary
  const leaves = fields.filter((el) => !isSentinel(el)) as (LeafField & { choiceList?: string })[];
  const requiredTotal = leaves.filter((f) => {
    if (!f.validators?.required) return false;
    return evalRelevant(f.validators.relevant, values);
  }).length;
  const requiredFilled = leaves.filter((f) => {
    if (!f.validators?.required) return false;
    if (!evalRelevant(f.validators.relevant, values)) return false;
    const v = values[f.key];
    return v != null && v !== '' && !(Array.isArray(v) && v.length === 0);
  }).length;

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-[var(--color-border)] bg-[var(--color-surface)]">
        <span className="text-sm font-semibold">{t('title')}</span>
        {projectLanguages.length > 1 && (
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs ms-auto"
            aria-label={t('language')}
          >
            {projectLanguages.map((l) => (
              <option key={l} value={l}>{l.toUpperCase()}</option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => { setValues({}); setErrors({}); }}
          className="rounded border border-[var(--color-border)] px-2 py-1 text-xs hover:bg-[var(--color-hover)] ms-auto"
          aria-label={t('reset')}
        >
          <span className="pi pi-refresh text-[10px]" />
        </button>
      </div>

      {/* Summary bar */}
      <div className="flex items-center gap-4 px-4 py-1.5 bg-[var(--color-surface-2,var(--color-surface))] border-b border-[var(--color-border)] text-xs text-[var(--color-muted)]">
        <span>{t('required')}: {requiredFilled} / {requiredTotal}</span>
        {Object.keys(errors).length > 0 && (
          <span className="text-red-600">{t('violations')}: {Object.keys(errors).length}</span>
        )}
      </div>

      {/* Form fields */}
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
        {fields.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)] text-center py-12">{t('noFields')}</p>
        ) : null}
        {fields.map((el, i) => {
          if (isSentinel(el)) {
            if ((el.type as string) === 'end_section') return null;
            const ext = el as SectionSentinel & { label?: unknown; key?: string };
            const sectionLabel = pickLabel(ext.label, lang) || ext.text || ext.key || '';
            return (
              <h3 key={i} className="text-sm font-semibold text-[var(--color-muted)] uppercase tracking-wide border-b border-[var(--color-border)] pb-1">
                {sectionLabel}
              </h3>
            );
          }
          const lf = el as LeafField & { choiceList?: string };
          if ((lf.type as string) === 'hidden' || (lf.type as string) === 'calculate') return null;
          const relevant = evalRelevant(lf.validators?.relevant, values);
          if (!relevant) return null;
          return (
            <FieldRenderer
              key={i}
              field={lf}
              lang={lang}
              value={values[lf.key]}
              error={errors[lf.key]}
              choiceLists={choiceLists}
              onChange={(v) => handleChange(lf.key, v, lf)}
            />
          );
        })}
      </div>
    </div>
  );
}
