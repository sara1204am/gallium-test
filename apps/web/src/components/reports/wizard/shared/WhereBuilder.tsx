// [WIZ-EPIC]
import React, { useState, useEffect } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';

export interface WhereBuilderProps {
  fields: string[];
  value: Record<string, unknown>;
  onChange: (where: Record<string, unknown>) => void;
}

const OPERATORS = [
  { label: 'es igual a', value: 'equals' },
  { label: 'no es igual a', value: 'not' },
  { label: 'contiene', value: 'contains' },
  { label: 'empieza con', value: 'startsWith' },
  { label: 'termina con', value: 'endsWith' },
  { label: 'es mayor que', value: 'gt' },
  { label: 'es menor que', value: 'lt' },
  { label: 'es nulo', value: 'isNull' },
  { label: 'no es nulo', value: 'isNotNull' },
];

interface SimpleCondition {
  id: string;
  field: string;
  operator: string;
  val: string;
}

function parseToSimple(where: Record<string, unknown>): SimpleCondition[] | null {
  const conds: SimpleCondition[] = [];
  for (const [key, val] of Object.entries(where)) {
    if (key === 'AND' || key === 'OR' || key === 'NOT') return null; // Too complex
    if (val === null) {
      conds.push({ id: Math.random().toString(), field: key, operator: 'isNull', val: '' });
      continue;
    }
    if (typeof val === 'object' && !Array.isArray(val)) {
      const keys = Object.keys(val as Record<string, unknown>);
      if (keys.length === 1) {
        const op = keys[0]!;
        let opVal = (val as Record<string, unknown>)[op];
        if (op === 'not' && opVal === null) {
          conds.push({ id: Math.random().toString(), field: key, operator: 'isNotNull', val: '' });
        } else {
          conds.push({ id: Math.random().toString(), field: key, operator: op, val: String(opVal) });
        }
      } else {
        return null; // Too complex
      }
    } else {
      // Implicit equals
      conds.push({ id: Math.random().toString(), field: key, operator: 'equals', val: String(val) });
    }
  }
  return conds;
}

function buildFromSimple(conds: SimpleCondition[]): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  for (const c of conds) {
    if (!c.field) continue;
    if (c.operator === 'isNull') {
      where[c.field] = null;
    } else if (c.operator === 'isNotNull') {
      where[c.field] = { not: null };
    } else if (c.operator === 'equals') {
      where[c.field] = c.val;
    } else {
      where[c.field] = { [c.operator]: c.val };
    }
  }
  return where;
}

export function WhereBuilder({ fields, value, onChange }: WhereBuilderProps) {
  const [mode, setMode] = useState<'simple' | 'advanced'>('simple');
  const [jsonText, setJsonText] = useState(() => JSON.stringify(value, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [simpleConds, setSimpleConds] = useState<SimpleCondition[]>([]);
  const [parseWarn, setParseWarn] = useState(false);

  // Sync prop value to simpleConds on mount or when mode is simple
  useEffect(() => {
    if (mode === 'simple') {
      const parsed = parseToSimple(value);
      if (parsed) {
        setSimpleConds(parsed);
        setParseWarn(false);
      } else {
        setParseWarn(true);
        setMode('advanced'); // Force advanced if too complex
        setJsonText(JSON.stringify(value, null, 2));
      }
    } else {
      setJsonText(JSON.stringify(value, null, 2));
    }
  }, [value, mode]);

  function handleSimpleChange(newConds: SimpleCondition[]) {
    setSimpleConds(newConds);
    onChange(buildFromSimple(newConds));
  }

  function handleJsonBlur() {
    try {
      const parsed = JSON.parse(jsonText);
      setJsonError(null);
      onChange(parsed);
    } catch {
      setJsonError('JSON Inválido');
    }
  }

  const fieldOptions = fields.map((f) => ({ label: f, value: f }));

  return (
    <div className="flex flex-col gap-3">
      {/* Tabs */}
      <div className="flex gap-2 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setMode('simple')}
          className={`px-3 py-1 text-xs font-medium border-b-2 ${mode === 'simple' ? 'border-primary text-primary' : 'border-transparent text-gray-500'}`}
        >
          Visual
        </button>
        <button
          type="button"
          onClick={() => setMode('advanced')}
          className={`px-3 py-1 text-xs font-medium border-b-2 ${mode === 'advanced' ? 'border-primary text-primary' : 'border-transparent text-gray-500'}`}
        >
          JSON Avanzado
        </button>
      </div>

      {mode === 'simple' && (
        <div className="flex flex-col gap-2">
          {simpleConds.length === 0 && (
            <p className="text-xs text-gray-400 italic">No hay filtros aplicados.</p>
          )}
          {simpleConds.map((c, i) => (
            <div key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Dropdown
                value={c.field}
                options={fieldOptions}
                onChange={(e) => {
                  const n = [...simpleConds];
                  n[i]!.field = e.value as string;
                  handleSimpleChange(n);
                }}
                placeholder="Campo"
                className="w-40 text-xs"
                style={{ height: 32 }}
                pt={{ input: { style: { height: '100%', padding: '0 8px', display: 'flex', alignItems: 'center', fontSize: 12 } } }}
              />
              <Dropdown
                value={c.operator}
                options={OPERATORS}
                onChange={(e) => {
                  const n = [...simpleConds];
                  n[i]!.operator = e.value as string;
                  handleSimpleChange(n);
                }}
                className="w-40 text-xs"
                style={{ height: 32 }}
                pt={{ input: { style: { height: '100%', padding: '0 8px', display: 'flex', alignItems: 'center', fontSize: 12 } } }}
              />
              {c.operator !== 'isNull' && c.operator !== 'isNotNull' && (
                <InputText
                  value={c.val}
                  onChange={(e) => {
                    const n = [...simpleConds];
                    n[i]!.val = e.target.value;
                    handleSimpleChange(n);
                  }}
                  placeholder="Valor..."
                  style={{ flex: 1, height: 32, fontSize: 12, padding: '0 8px' }}
                />
              )}
              <button
                type="button"
                onClick={() => handleSimpleChange(simpleConds.filter((_, idx) => idx !== i))}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#ef4444', padding: '0 4px', display: 'flex', alignItems: 'center' }}
              >
                <i className="pi pi-times" style={{ fontSize: 12 }} />
              </button>
            </div>
          ))}
          <Button
            label="+ Agregar filtro"
            text size="small"
            style={{ fontSize: 12, alignSelf: 'flex-start', padding: '4px 8px' }}
            onClick={() => handleSimpleChange([...simpleConds, { id: Math.random().toString(), field: fields[0] || '', operator: 'equals', val: '' }])}
          />
        </div>
      )}

      {mode === 'advanced' && (
        <div className="flex flex-col gap-1">
          {parseWarn && (
            <div className="text-xs text-amber-600 bg-amber-50 p-2 rounded border border-amber-200 mb-2">
              <i className="pi pi-exclamation-triangle mr-1" />
              El JSON es muy complejo para el modo visual. Editá manualmente o borrá el filtro para volver.
            </div>
          )}
          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            onBlur={handleJsonBlur}
            rows={6}
            spellCheck={false}
            className="w-full rounded border border-gray-300 p-2 font-mono text-xs"
          />
          {jsonError && <span className="text-xs text-red-500">{jsonError}</span>}
          <p className="text-[10px] text-gray-400">
            Soporta interpolación con {'{{paramName}}'}. Por ejemplo: {`{"officeId": "{{officeId}}"}`}
          </p>
        </div>
      )}
    </div>
  );
}
