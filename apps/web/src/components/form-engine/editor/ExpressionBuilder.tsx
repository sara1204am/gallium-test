'use client';

// Form Engine — visual Expression Builder (prototype `ExpressionBuilder` from
// ai.jsx, simplified to the dialog footer's "Test" action + Apply).
//
// A PrimeReact `Dialog` that lets the author compose a constraint / relevance /
// calculation expression as a list of `[field-key | operator | value]` rows
// joined by AND. The compiled expression is mirrored at the bottom of the
// dialog as a read-only mono preview; pressing **Test** parses it against
// the known field keys (no data eval — we just check `${ref}` reachability)
// and shows a small green/red summary inline; pressing **Apply** calls
// `onApply(expression)` and closes.
//
// We intentionally keep this dialog narrow in scope: it's the "make me a
// simple AND-of-conditions expression" tool that ValidationTab + LogicTab
// both reach for. Authoring with formula.js functions still works via the
// raw `ExprField` input — this dialog returns the compiled string the same
// way, so the field is happy either way.

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { extractRefs } from '../ui/ExpressionInput';

type Op = '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains';

interface BuilderRow {
  key: string;
  op: Op;
  value: string;
}

export interface ExpressionBuilderProps {
  open: boolean;
  onClose: () => void;
  /** Initial expression — parsed into rows if possible; otherwise editable raw. */
  initial: string;
  /** Field keys an expression may reference. */
  knownKeys: string[];
  /** What kind of expression is being authored — drives the dialog title. */
  kind: 'constraint' | 'relevant' | 'calculation';
  /** Called with the compiled expression when the author clicks Apply. */
  onApply: (expression: string) => void;
}

/** Parse `${k} op "v" [and …]` into rows. Returns null for non-trivial input. */
function parseRows(expr: string | undefined): BuilderRow[] | null {
  if (!expr || !expr.trim()) return [];
  if (/\bor\b/i.test(expr) || /\|\|/.test(expr) || /[()]/.test(expr)) return null;
  const parts = expr.split(/\s+(?:and|&&)\s+/i);
  const out: BuilderRow[] = [];
  for (const raw of parts) {
    const m = raw.match(/^\s*\$\{([^}]+)\}\s*(=|!=|>=|<=|>|<|contains)\s*(.+?)\s*$/i);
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
    out.push({ key: mk, op: mop.toLowerCase() as Op, value: v });
  }
  return out;
}

/** Emit the canonical AND-joined expression from the visual rows. */
function emit(rows: BuilderRow[]): string {
  return rows
    .filter((r) => r.key)
    .map((r) => {
      const v = r.value;
      const isNumber = /^-?\d+(\.\d+)?$/.test(v);
      const isBool = v === 'true' || v === 'false';
      const isRef = /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/.test(v);
      const formatted = isNumber || isBool || isRef ? v : `'${v.replace(/'/g, "\\'")}'`;
      return `\${${r.key}} ${r.op} ${formatted}`;
    })
    .join(' and ');
}

export function ExpressionBuilder({
  open,
  onClose,
  initial,
  knownKeys,
  kind,
  onApply,
}: ExpressionBuilderProps) {
  const t = useTranslations('formEngine.editor.exprBuilder');
  const tOp = useTranslations('formEngine.editor.logicTab.op');

  // The dialog manages its own draft state so the parent doesn't see partial
  // edits until Apply is pressed.
  const [rows, setRows] = useState<BuilderRow[]>([]);
  const [raw, setRaw] = useState('');
  const [rawMode, setRawMode] = useState(false);
  const [testResult, setTestResult] = useState<
    | { ok: true; refCount: number }
    | { ok: false; bad: string[] }
    | null
  >(null);

  useEffect(() => {
    if (!open) return;
    const parsed = parseRows(initial);
    if (parsed == null) {
      setRows([]);
      setRaw(initial);
      setRawMode(true);
    } else {
      setRows(parsed);
      setRaw('');
      setRawMode(false);
    }
    setTestResult(null);
  }, [open, initial]);

  const keyOptions = useMemo(
    () => knownKeys.map((k) => ({ value: k, label: k })),
    [knownKeys],
  );

  const opOptions: Array<{ value: Op; label: string }> = [
    { value: '=', label: tOp('eq') },
    { value: '!=', label: tOp('neq') },
    { value: '>', label: tOp('gt') },
    { value: '>=', label: tOp('gte') },
    { value: '<', label: tOp('lt') },
    { value: '<=', label: tOp('lte') },
    { value: 'contains', label: tOp('contains') },
  ];

  const compiled = rawMode ? raw : emit(rows);

  const noOtherFields = keyOptions.length === 0;
  const fallbackKey = keyOptions[0]?.value ?? '';

  const addRow = () => {
    setRows((rs) => [...rs, { key: fallbackKey, op: '=', value: '' }]);
    setTestResult(null);
  };

  const updateRow = (idx: number, patch: Partial<BuilderRow>) => {
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
    setTestResult(null);
  };

  const removeRow = (idx: number) => {
    setRows((rs) => rs.filter((_, i) => i !== idx));
    setTestResult(null);
  };

  const runTest = () => {
    const refs = extractRefs(compiled);
    const bad = refs.filter((r) => !knownKeys.includes(r));
    if (bad.length === 0) setTestResult({ ok: true, refCount: refs.length });
    else setTestResult({ ok: false, bad });
  };

  const titleKey = kind === 'calculation' ? 'titleCalc' : kind === 'relevant' ? 'titleRelevant' : 'titleConstraint';

  return (
    <AppDialog
      visible={open}
      onHide={onClose}
      header={
        <span className="fe-ed-exprbuilder-head">
          <i className="pi pi-code" aria-hidden />
          {t(titleKey)}
        </span>
      }
      style={{ width: 'min(640px, 95vw)' }}
      footer={
        <div className="fe-ed-exprbuilder-footer">
          <Button
            type="button"
            text
            size="small"
            icon="pi pi-play"
            label={t('test')}
            onClick={runTest}
            disabled={!compiled.trim()}
          />
          {testResult?.ok && (
            <span className="fe-ed-exprbuilder-test ok" role="status">
              <i className="pi pi-check-circle" aria-hidden />{' '}
              {t('testOk', { count: testResult.refCount })}
            </span>
          )}
          {testResult && !testResult.ok && (
            <span className="fe-ed-exprbuilder-test bad" role="alert">
              <i className="pi pi-exclamation-triangle" aria-hidden />{' '}
              {t('testBad', { refs: testResult.bad.join(', ') })}
            </span>
          )}
          <span style={{ flex: 1 }} />
          <Button type="button" text size="small" label={t('cancel')} onClick={onClose} />
          <Button
            type="button"
            size="small"
            icon="pi pi-check"
            label={t('apply')}
            onClick={() => {
              onApply(compiled);
              onClose();
            }}
          />
        </div>
      }
      className="fe-ed-exprbuilder"
    >
      <div className="fe-ed-exprbuilder-body">
        <p className="fe-ed-field-hint">{t('hint')}</p>

        {!rawMode && (
          <div className="fe-ed-exprbuilder-rows">
            {rows.length === 0 ? (
              <div className="fe-ed-exprbuilder-empty">
                <i className="pi pi-list" aria-hidden />
                <span>{t('emptyHint')}</span>
                <Button
                  type="button"
                  icon="pi pi-plus"
                  text
                  size="small"
                  label={t('addCondition')}
                  onClick={addRow}
                  disabled={noOtherFields}
                />
              </div>
            ) : (
              <>
                {rows.map((r, i) => (
                  <div key={i} className="fe-ed-exprbuilder-row">
                    <span className="fe-ed-logic-conj">
                      {i === 0 ? t('when') : t('and')}
                    </span>
                    <Dropdown
                      value={r.key}
                      options={keyOptions}
                      onChange={(e) => updateRow(i, { key: String(e.value) })}
                      placeholder={t('fieldKey')}
                      className="fe-ed-logic-key"
                    />
                    <Dropdown
                      value={r.op}
                      options={opOptions}
                      onChange={(e) => updateRow(i, { op: e.value as Op })}
                      className="fe-ed-logic-op"
                    />
                    <InputText
                      value={r.value}
                      onChange={(e) => updateRow(i, { value: e.target.value })}
                      placeholder={t('value')}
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
                      onClick={() => removeRow(i)}
                    />
                  </div>
                ))}
                <Button
                  type="button"
                  icon="pi pi-plus"
                  text
                  size="small"
                  label={t('addAnother')}
                  onClick={addRow}
                  disabled={noOtherFields}
                />
              </>
            )}
          </div>
        )}

        {rawMode && (
          <div className="fe-ed-exprbuilder-raw">
            <label className="fe-ed-field-label" htmlFor="fe-ed-exprbuilder-raw-input">
              {t('rawLabel')}
            </label>
            <InputText
              id="fe-ed-exprbuilder-raw-input"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              className="fe-ed-mono-input w-full"
              spellCheck={false}
            />
            <p className="fe-ed-field-hint">{t('rawHint')}</p>
          </div>
        )}

        <div className="fe-ed-exprbuilder-preview">
          <span className="fe-ed-field-label">{t('previewLabel')}</span>
          <code className="fe-ed-exprbuilder-preview-code">
            {compiled || t('empty')}
          </code>
          <Button
            type="button"
            text
            size="small"
            label={rawMode ? t('switchToVisual') : t('switchToRaw')}
            onClick={() => {
              if (rawMode) {
                // Try to parse the raw text back into rows; if not possible,
                // we stay in raw mode (rows panel will be empty).
                const parsed = parseRows(raw);
                if (parsed) {
                  setRows(parsed);
                  setRawMode(false);
                }
              } else {
                setRaw(emit(rows));
                setRawMode(true);
              }
            }}
          />
        </div>
      </div>
    </AppDialog>
  );
}
