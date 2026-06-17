'use client';
// [WIZ-EPIC]
import { useRef, useState, useEffect } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import { useTranslations } from 'next-intl';
import type { ParameterDef } from '@ga10/shared';

export interface WhereBuilderProps {
  fields: string[];
  value: Record<string, unknown>;
  /** Parameters declared by the conditions in "param" mode (their {{tokens}}). */
  params?: ParameterDef[];
  onChange: (where: Record<string, unknown>, params: ParameterDef[]) => void;
}

const OPERATOR_VALUES = [
  'equals', 'not', 'contains', 'startsWith', 'endsWith',
  'gt', 'lt', 'isNull', 'isNotNull',
] as const;

const PARAM_TYPES: ParameterDef['type'][] = ['string', 'number', 'date', 'boolean', 'enum'];

type ValueMode = 'fixed' | 'param';
type Combinator = 'AND' | 'OR';

interface SimpleCondition {
  id: string;
  field: string;
  operator: string;
  /** In fixed mode: the literal value. In param mode: the parameter name. */
  val: string;
  valueMode: ValueMode;
}

interface ParsedWhere {
  conds: SimpleCondition[];
  combinator: Combinator;
}

const TOKEN_RE = /^\{\{\s*([\w.]+)\s*\}\}$/;
let _idSeq = 0;
const nextId = () => `c${_idSeq++}`;

function asCondition(field: string, operator: string, raw: unknown): SimpleCondition {
  const str = String(raw);
  const tok = str.match(TOKEN_RE);
  return {
    id: nextId(),
    field,
    operator,
    val: tok ? tok[1]!.trim() : str,
    valueMode: tok ? 'param' : 'fixed',
  };
}

/** Parse a single `{ field: clause }` entry into one condition (null if too complex). */
function parseEntry(key: string, val: unknown): SimpleCondition | null {
  if (val === null) {
    return { id: nextId(), field: key, operator: 'isNull', val: '', valueMode: 'fixed' };
  }
  if (typeof val === 'object' && !Array.isArray(val)) {
    const keys = Object.keys(val as Record<string, unknown>);
    if (keys.length !== 1) return null; // too complex
    const op = keys[0]!;
    const opVal = (val as Record<string, unknown>)[op];
    if (op === 'not' && opVal === null) {
      return { id: nextId(), field: key, operator: 'isNotNull', val: '', valueMode: 'fixed' };
    }
    if (!OPERATOR_VALUES.includes(op as (typeof OPERATOR_VALUES)[number])) return null;
    return asCondition(key, op, opVal);
  }
  // Implicit equals
  return asCondition(key, 'equals', val);
}

/** Parse a one-key object `{ field: clause }` (used for AND/OR array elements). */
function parseObjectEntry(el: unknown): SimpleCondition | null {
  if (el === null || typeof el !== 'object' || Array.isArray(el)) return null;
  const keys = Object.keys(el as Record<string, unknown>);
  if (keys.length !== 1) return null; // nested groups not supported in visual mode
  const k = keys[0]!;
  if (k === 'AND' || k === 'OR' || k === 'NOT') return null;
  return parseEntry(k, (el as Record<string, unknown>)[k]);
}

function parseToSimple(where: Record<string, unknown>): ParsedWhere | null {
  const keys = Object.keys(where);

  // Top-level AND / OR group with an array of simple conditions.
  if (keys.length === 1 && (keys[0] === 'AND' || keys[0] === 'OR')) {
    const arr = where[keys[0]!];
    if (!Array.isArray(arr)) return null;
    const conds: SimpleCondition[] = [];
    for (const el of arr) {
      const c = parseObjectEntry(el);
      if (!c) return null;
      conds.push(c);
    }
    return { conds, combinator: keys[0] as Combinator };
  }

  // Anything explicitly using AND/OR/NOT mixed with other keys is too complex.
  if (keys.includes('AND') || keys.includes('OR') || keys.includes('NOT')) return null;

  // Flat object → implicit AND across its keys.
  const conds: SimpleCondition[] = [];
  for (const [key, val] of Object.entries(where)) {
    const c = parseEntry(key, val);
    if (!c) return null;
    conds.push(c);
  }
  return { conds, combinator: 'AND' };
}

/** The value written into the where clause for a condition: a `{{token}}` in
 *  param mode (so the resolver substitutes it), or the literal otherwise. */
function whereValue(c: SimpleCondition): string {
  if (c.valueMode === 'param') return c.val ? `{{${c.val}}}` : '';
  return c.val;
}

/** Build the `{ field: clause }` value for one condition (null if it has no field). */
function condEntry(c: SimpleCondition): [string, unknown] | null {
  if (!c.field) return null;
  if (c.operator === 'isNull') return [c.field, null];
  if (c.operator === 'isNotNull') return [c.field, { not: null }];
  if (c.operator === 'equals') return [c.field, whereValue(c)];
  return [c.field, { [c.operator]: whereValue(c) }];
}

function buildFromSimple(conds: SimpleCondition[], combinator: Combinator): Record<string, unknown> {
  const entries = conds.map(condEntry).filter((e): e is [string, unknown] => e !== null);
  if (entries.length === 0) return {};
  if (entries.length === 1) return Object.fromEntries(entries);

  if (combinator === 'OR') {
    return { OR: entries.map(([k, v]) => ({ [k]: v })) };
  }
  // AND: keep the natural flat object when fields are distinct (cleaner, backward
  // compatible); fall back to an explicit AND array when a field repeats.
  const fieldNames = entries.map(([k]) => k);
  const hasDuplicate = new Set(fieldNames).size !== fieldNames.length;
  if (hasDuplicate) return { AND: entries.map(([k, v]) => ({ [k]: v })) };
  return Object.fromEntries(entries);
}

export function WhereBuilder({ fields, value, params, onChange }: WhereBuilderProps) {
  const t = useTranslations('reports.wizard.where');
  const OPERATORS = OPERATOR_VALUES.map((v) => ({ label: t(`operators.${v}`), value: v }));
  const TYPE_OPTIONS = PARAM_TYPES.map((v) => ({ label: t(`paramTypes.${v}`), value: v }));

  // Initial parse seeds the visual state (so the first render already has stable ids).
  const initial = parseToSimple(value);
  const [mode, setMode] = useState<'simple' | 'advanced'>(initial ? 'simple' : 'advanced');
  const [combinator, setCombinator] = useState<Combinator>(initial?.combinator ?? 'AND');
  const [simpleConds, setSimpleConds] = useState<SimpleCondition[]>(initial?.conds ?? []);
  const [parseWarn, setParseWarn] = useState(initial === null);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(value, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  // Per-name parameter metadata (type / label / enum options / required), seeded from props.
  const [paramMeta, setParamMeta] = useState<Record<string, ParameterDef>>(
    () => Object.fromEntries((params ?? []).map((p) => [p.name, p])),
  );

  // Tracks the last where WE emitted, so the parent echoing `value` back does not
  // trigger a re-parse (which would regenerate ids, remount inputs and steal focus).
  const lastEmittedRef = useRef<string>(JSON.stringify(value));
  const prevModeRef = useRef(mode);

  // Re-sync from the prop only on genuine external changes or when (re)entering simple mode.
  useEffect(() => {
    const switchedToSimple = prevModeRef.current !== 'simple' && mode === 'simple';
    prevModeRef.current = mode;

    if (mode !== 'simple') {
      setJsonText(JSON.stringify(value, null, 2));
      return;
    }

    const incoming = JSON.stringify(value);
    if (!switchedToSimple && incoming === lastEmittedRef.current) return; // our own echo

    const parsed = parseToSimple(value);
    if (parsed) {
      setSimpleConds(parsed.conds);
      setCombinator(parsed.combinator);
      setParseWarn(false);
      lastEmittedRef.current = incoming;
    } else {
      setParseWarn(true);
      setMode('advanced');
      setJsonText(JSON.stringify(value, null, 2));
    }
  }, [value, mode]);

  // Build the ParameterDef[] referenced by param-mode conditions (deduped by name),
  // pulling type/label/options from `meta` and falling back to a required string.
  function buildParams(conds: SimpleCondition[], meta: Record<string, ParameterDef>): ParameterDef[] {
    const out: ParameterDef[] = [];
    const seen = new Set<string>();
    for (const c of conds) {
      if (c.valueMode !== 'param' || !c.val || seen.has(c.val)) continue;
      seen.add(c.val);
      out.push(meta[c.val] ?? { name: c.val, type: 'string', required: true });
    }
    return out;
  }

  function emit(conds: SimpleCondition[], meta: Record<string, ParameterDef>, comb: Combinator) {
    const where = buildFromSimple(conds, comb);
    lastEmittedRef.current = JSON.stringify(where);
    onChange(where, buildParams(conds, meta));
  }

  function handleSimpleChange(newConds: SimpleCondition[]) {
    setSimpleConds(newConds);
    emit(newConds, paramMeta, combinator);
  }

  function changeCombinator(comb: Combinator) {
    setCombinator(comb);
    emit(simpleConds, paramMeta, comb);
  }

  // Update a single param's metadata (type/label/options/required) and re-emit.
  function patchParamMeta(name: string, patch: Partial<ParameterDef>) {
    const base = paramMeta[name] ?? { name, type: 'string', required: true };
    const next = { ...paramMeta, [name]: { ...base, ...patch, name } };
    setParamMeta(next);
    emit(simpleConds, next, combinator);
  }

  function patchCond(i: number, patch: Partial<SimpleCondition>) {
    const n = simpleConds.map((c, idx) => (idx === i ? { ...c, ...patch } : c));
    handleSimpleChange(n);
  }

  function handleJsonBlur() {
    try {
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      setJsonError(null);
      const result = parseToSimple(parsed);
      lastEmittedRef.current = JSON.stringify(parsed);
      onChange(parsed, buildParams(result?.conds ?? [], paramMeta));
    } catch {
      setJsonError(t('invalidJson'));
    }
  }

  const fieldOptions = fields.map((f) => ({ label: f, value: f }));

  return (
    <div className="flex flex-col gap-3">
      {/* Tabs */}
      <div className="flex gap-2 border-b border-[var(--color-border)]">
        <button
          type="button"
          onClick={() => setMode('simple')}
          className={`px-3 py-1 text-xs font-medium border-b-2 ${mode === 'simple' ? 'border-primary text-primary' : 'border-transparent text-[var(--color-muted)]'}`}
        >
          {t('tabVisual')}
        </button>
        <button
          type="button"
          onClick={() => setMode('advanced')}
          className={`px-3 py-1 text-xs font-medium border-b-2 ${mode === 'advanced' ? 'border-primary text-primary' : 'border-transparent text-[var(--color-muted)]'}`}
        >
          {t('tabAdvanced')}
        </button>
      </div>

      {mode === 'simple' && (
        <div className="flex flex-col gap-2">
          {simpleConds.length === 0 && (
            <p className="text-xs text-[var(--color-faint)] italic">{t('noFilters')}</p>
          )}

          {/* AND / OR combinator — only meaningful with 2+ conditions */}
          {simpleConds.length >= 2 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--color-muted, #6b7280)' }}>
              <span>{t('matchLabel')}</span>
              <div style={{ display: 'inline-flex', border: '1px solid var(--color-border, #e5e7eb)', borderRadius: 6, overflow: 'hidden' }}>
                {(['AND', 'OR'] as const).map((comb) => (
                  <button
                    key={comb}
                    type="button"
                    onClick={() => changeCombinator(comb)}
                    style={{
                      border: 'none',
                      cursor: 'pointer',
                      padding: '4px 12px',
                      fontSize: 12,
                      fontWeight: 600,
                      background: combinator === comb ? 'var(--color-primary, #2563eb)' : 'var(--color-surface, #fff)',
                      color: combinator === comb ? 'var(--color-primary-fg, #fff)' : 'var(--color-muted, #6b7280)',
                    }}
                  >
                    {comb === 'AND' ? t('matchAll') : t('matchAny')}
                  </button>
                ))}
              </div>
            </div>
          )}

          {simpleConds.map((c, i) => {
            const hasValue = c.operator !== 'isNull' && c.operator !== 'isNotNull';
            const meta = paramMeta[c.val] ?? { name: c.val, type: 'string' as const, required: true };
            return (
              <div key={c.id} style={{ display: 'flex', flexDirection: 'column' }}>
                {/* Connector chip between rows */}
                {i > 0 && (
                  <span style={{ alignSelf: 'flex-start', margin: '1px 0 3px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.04em', color: 'var(--color-primary, #2563eb)', background: '#eef2ff', padding: '1px 8px', borderRadius: 99 }}>
                    {combinator === 'AND' ? t('connectorAnd') : t('connectorOr')}
                  </span>
                )}

                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap', padding: '8px 10px', border: '1px solid #f1f1f4', borderRadius: 8, background: 'var(--color-surface-2, #f9fafb)' }}>
                  <Dropdown
                    value={c.field}
                    options={fieldOptions}
                    onChange={(e) => patchCond(i, { field: e.value as string })}
                    placeholder={t('fieldPlaceholder')}
                    filter={fieldOptions.length > 8}
                    className="w-40 text-xs"
                    style={{ height: 32 }}
                    pt={{ input: { style: { height: '100%', padding: '0 8px', display: 'flex', alignItems: 'center', fontSize: 12 } } }}
                  />
                  <Dropdown
                    value={c.operator}
                    options={OPERATORS}
                    onChange={(e) => patchCond(i, { operator: e.value as string })}
                    className="w-40 text-xs"
                    style={{ height: 32 }}
                    pt={{ input: { style: { height: '100%', padding: '0 8px', display: 'flex', alignItems: 'center', fontSize: 12 } } }}
                  />

                  {hasValue && (
                    <>
                      {/* Fixed value ⇄ Parameter toggle */}
                      <Button
                        type="button"
                        text
                        size="small"
                        icon={c.valueMode === 'param' ? 'pi pi-bookmark-fill' : 'pi pi-pencil'}
                        tooltip={c.valueMode === 'param' ? t('modeParam') : t('modeFixed')}
                        tooltipOptions={{ position: 'top' }}
                        onClick={() => patchCond(i, { valueMode: c.valueMode === 'param' ? 'fixed' : 'param', val: '' })}
                        style={{ height: 32, width: 32, padding: 0, flexShrink: 0, color: c.valueMode === 'param' ? 'var(--color-primary, #2563eb)' : undefined }}
                      />

                      {c.valueMode === 'fixed' ? (
                        <InputText
                          value={c.val}
                          onChange={(e) => patchCond(i, { val: e.target.value })}
                          placeholder={t('valuePlaceholder')}
                          style={{ flex: 1, minWidth: 140, height: 32, fontSize: 12, padding: '0 8px' }}
                        />
                      ) : (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1, minWidth: 220, alignItems: 'center', padding: '6px 8px', background: '#eef2ff', border: '1px solid #e0e7ff', borderRadius: 6 }}>
                          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-primary, #2563eb)', letterSpacing: '0.04em', textTransform: 'uppercase', flexShrink: 0 }}>
                            <i className="pi pi-bookmark-fill" style={{ fontSize: 9, marginRight: 4 }} />
                            {t('paramBadge')}
                          </span>
                          <InputText
                            value={c.val}
                            onChange={(e) => patchCond(i, { val: e.target.value.replace(/[^\w]/g, '') })}
                            placeholder={t('paramNamePlaceholder')}
                            style={{ flex: 1, minWidth: 110, height: 30, fontSize: 12, padding: '0 8px' }}
                          />
                          <Dropdown
                            value={meta.type}
                            options={TYPE_OPTIONS}
                            onChange={(e) => patchParamMeta(c.val, { type: e.value as ParameterDef['type'] })}
                            disabled={!c.val}
                            className="text-xs"
                            style={{ height: 30, width: 100 }}
                            pt={{ input: { style: { height: '100%', padding: '0 8px', display: 'flex', alignItems: 'center', fontSize: 12 } } }}
                          />
                          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--color-muted, #6b7280)', cursor: c.val ? 'pointer' : 'default', flexShrink: 0 }}>
                            <Checkbox
                              checked={meta.required !== false}
                              disabled={!c.val}
                              onChange={(e) => patchParamMeta(c.val, { required: !!e.checked })}
                            />
                            {t('required')}
                          </label>
                          {meta.type === 'enum' && (
                            <InputText
                              value={(meta.options ?? []).join(', ')}
                              onChange={(e) =>
                                patchParamMeta(c.val, {
                                  options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                                })
                              }
                              placeholder={t('paramOptionsPlaceholder')}
                              disabled={!c.val}
                              style={{ flexBasis: '100%', minWidth: 120, height: 30, fontSize: 12, padding: '0 8px' }}
                            />
                          )}
                        </div>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => handleSimpleChange(simpleConds.filter((_, idx) => idx !== i))}
                    title={t('removeFilter')}
                    style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-danger, #dc2626)', padding: '0 4px', display: 'flex', alignItems: 'center', height: 32 }}
                  >
                    <i className="pi pi-times" style={{ fontSize: 12 }} />
                  </button>
                </div>
              </div>
            );
          })}
          <Button
            label={t('addFilter')}
            text size="small"
            style={{ fontSize: 12, alignSelf: 'flex-start', padding: '4px 8px' }}
            onClick={() => handleSimpleChange([...simpleConds, { id: nextId(), field: fields[0] || '', operator: 'equals', val: '', valueMode: 'fixed' }])}
          />
        </div>
      )}

      {mode === 'advanced' && (
        <div className="flex flex-col gap-1">
          {parseWarn && (
            <div className="text-xs text-[var(--color-warning)] bg-amber-50 dark:bg-amber-950/40 p-2 rounded border border-[var(--color-warning)] mb-2">
              <i className="pi pi-exclamation-triangle mr-1" />
              {t('tooComplex')}
            </div>
          )}
          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            onBlur={handleJsonBlur}
            rows={6}
            spellCheck={false}
            className="w-full rounded border border-[var(--color-border)] p-2 font-mono text-xs"
          />
          {jsonError && <span className="text-xs text-[var(--color-danger)]">{jsonError}</span>}
          <p className="text-[10px] text-[var(--color-faint)]">
            {t('interpolationHint', { syntax: '{{paramName}}', example: '{"officeId": "{{officeId}}"}' })}
          </p>
        </div>
      )}
    </div>
  );
}
