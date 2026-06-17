# Subscription Wizard UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the subscription wizard's parameter step so it renders guided controls from the template's declared metadata, validates against real data inline before saving, and stores only re-runnable params.

**Architecture:** The wizard renders 100% from `template.parameters` (report-level `ParameterDef[]`) + two declarative registries (a control registry and an entity-source registry), so new reports/params need no wizard changes. A single datasource per report is assumed. Inline preview (reusing `POST /api/reports/datasources/preview`) gates advancing. Scheduled execution is explicitly out of scope.

**Tech Stack:** Next.js (App Router, React 19), PrimeReact 10.8, TanStack Query, next-intl, Vitest + React Testing Library, `@ga10/shared` types.

**Spec:** `docs/superpowers/specs/2026-06-01-subscription-wizard-ux-design.md`

---

## File Structure

| File | Responsibility |
|------|----------------|
| `packages/shared/src/types/reports.ts` | (modify) Add optional `widget`/`source` to `ParameterDef` |
| `apps/web/src/components/reports/subscription/param-controls.ts` | (new) Pure helpers: `resolveControlKind`, `validateParam`, `allRequiredValid` |
| `apps/web/src/components/reports/subscription/entity-sources.ts` | (new) Entity-source registry + `getEntitySource`, `formatEntityLabel`, `searchEntity` |
| `apps/web/src/components/reports/subscription/preview-request.ts` | (new) `buildPreviewRequest(ds, params)` |
| `apps/web/src/components/reports/subscription/controls/EntityParamControl.tsx` | (new) Entity search autocomplete |
| `apps/web/src/components/reports/subscription/controls/DateParamControl.tsx` | (new) Dynamic/fixed date control |
| `apps/web/src/components/reports/subscription/controls/ParamControl.tsx` | (new) Control dispatcher |
| `apps/web/src/components/reports/subscription/ParamsStep.tsx` | (new) Step 2: controls + inline test panel + gate |
| `apps/web/src/components/reports/subscription/SubscriptionWizard.tsx` | (modify) Use `ParamsStep`, single-slice storage, gating; remove old param helpers |
| `apps/web/messages/*.json` | (modify) New i18n keys |
| `apps/web/prisma/seed.ts` | (modify) Declare `widget`/`source` on the ficha param |

---

## Task 1: Extend `ParameterDef` with `widget`/`source`

**Files:**
- Modify: `packages/shared/src/types/reports.ts:102-110`

- [ ] **Step 1: Add the optional fields**

In `packages/shared/src/types/reports.ts`, replace the `ParameterDef` interface (currently lines 102-110) with:

```ts
export interface ParameterDef {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'enum';
  label?: string;
  required?: boolean;
  default?: unknown;
  dynamicExpr?: string;
  options?: string[]; // for type 'enum'
  // UX hint for the subscription wizard. Optional & backward-compatible:
  // when absent the control is derived from `type`.
  widget?: 'auto' | 'text' | 'number' | 'boolean' | 'enum' | 'date' | 'entity';
  // Entity-source registry key — only meaningful when widget === 'entity'.
  source?: string;
}
```

- [ ] **Step 2: Verify the shared package still type-checks**

Run: `pnpm --filter @ga10/shared exec tsc --noEmit`
Expected: no errors. (If the package has no `tsc` script, run `npx tsc --noEmit -p packages/shared/tsconfig.json`.)

- [ ] **Step 3: Verify the web app still type-checks**

Run: `cd apps/web && npx tsc --noEmit -p tsconfig.json`
Expected: no NEW errors referencing `ParameterDef` (pre-existing unrelated errors may remain).

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/types/reports.ts
git commit -m "feat(reports): add optional widget/source hints to ParameterDef"
```

---

## Task 2: Pure control helpers (`param-controls.ts`)

**Files:**
- Create: `apps/web/src/components/reports/subscription/param-controls.ts`
- Test: `apps/web/src/components/reports/subscription/param-controls.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import type { ParameterDef } from '@ga10/shared';
import { resolveControlKind, validateParam, allRequiredValid } from './param-controls';

const p = (over: Partial<ParameterDef>): ParameterDef => ({ name: 'x', type: 'string', ...over });

describe('resolveControlKind', () => {
  it('uses widget when set', () => {
    expect(resolveControlKind(p({ widget: 'entity' }))).toBe('entity');
    expect(resolveControlKind(p({ widget: 'date' }))).toBe('date');
  });
  it('falls back to type when widget absent or auto', () => {
    expect(resolveControlKind(p({ type: 'enum' }))).toBe('enum');
    expect(resolveControlKind(p({ type: 'number' }))).toBe('number');
    expect(resolveControlKind(p({ type: 'date', widget: 'auto' }))).toBe('date');
    expect(resolveControlKind(p({ type: 'string' }))).toBe('text');
  });
});

describe('validateParam', () => {
  it('flags required-but-empty', () => {
    expect(validateParam(p({ required: true }), '')).toBe('required');
  });
  it('passes optional empty', () => {
    expect(validateParam(p({ required: false }), '')).toBeNull();
  });
  it('flags non-numeric number', () => {
    expect(validateParam(p({ type: 'number' }), 'abc')).toBe('number');
    expect(validateParam(p({ type: 'number' }), '42')).toBeNull();
  });
  it('flags enum value outside options', () => {
    expect(validateParam(p({ type: 'enum', options: ['a', 'b'] }), 'c')).toBe('enum');
    expect(validateParam(p({ type: 'enum', options: ['a', 'b'] }), 'a')).toBeNull();
  });
});

describe('allRequiredValid', () => {
  it('true only when every param validates', () => {
    const defs = [p({ name: 'id', required: true }), p({ name: 'n', type: 'number', required: false })];
    expect(allRequiredValid(defs, { id: '', n: '' })).toBe(false);
    expect(allRequiredValid(defs, { id: 'abc', n: 'x' })).toBe(false);
    expect(allRequiredValid(defs, { id: 'abc', n: '7' })).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/param-controls.test.ts`
Expected: FAIL — "Failed to resolve import './param-controls'".

- [ ] **Step 3: Write the implementation**

```ts
import type { ParameterDef } from '@ga10/shared';

export type ControlKind = 'text' | 'number' | 'boolean' | 'enum' | 'date' | 'entity';

/** Choose the guided control for a param: explicit widget wins, else derive from type. */
export function resolveControlKind(param: ParameterDef): ControlKind {
  switch (param.widget) {
    case 'entity':  return 'entity';
    case 'date':    return 'date';
    case 'enum':    return 'enum';
    case 'boolean': return 'boolean';
    case 'number':  return 'number';
    case 'text':    return 'text';
    default: break; // 'auto' or undefined
  }
  switch (param.type) {
    case 'enum':    return 'enum';
    case 'boolean': return 'boolean';
    case 'number':  return 'number';
    case 'date':    return 'date';
    default:        return 'text';
  }
}

/** Per-field validation. Returns an error code or null. */
export function validateParam(param: ParameterDef, value: string): 'required' | 'number' | 'enum' | null {
  const v = (value ?? '').trim();
  if (v === '') return param.required ? 'required' : null;
  if (param.type === 'number' && Number.isNaN(Number(v))) return 'number';
  if (param.type === 'enum' && param.options && !param.options.includes(v)) return 'enum';
  return null;
}

/** True when every declared param passes validation. */
export function allRequiredValid(params: ParameterDef[], values: Record<string, string>): boolean {
  return params.every((p) => validateParam(p, values[p.name] ?? '') === null);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/param-controls.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/subscription/param-controls.ts apps/web/src/components/reports/subscription/param-controls.test.ts
git commit -m "feat(reports): add param control-kind and validation helpers"
```

---

## Task 3: Entity-source registry (`entity-sources.ts`)

**Files:**
- Create: `apps/web/src/components/reports/subscription/entity-sources.ts`
- Test: `apps/web/src/components/reports/subscription/entity-sources.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it, vi, afterEach } from 'vitest';
import { getEntitySource, formatEntityLabel, searchEntity } from './entity-sources';

afterEach(() => { vi.restoreAllMocks(); });

describe('getEntitySource', () => {
  it('returns the beneficiary source', () => {
    expect(getEntitySource('beneficiary')?.url).toBe('/api/beneficiaries');
  });
  it('returns null for unknown/missing keys', () => {
    expect(getEntitySource('nope')).toBeNull();
    expect(getEntitySource(undefined)).toBeNull();
  });
});

describe('formatEntityLabel', () => {
  it('interpolates {field} tokens incl. nested paths', () => {
    const row = { firstName: 'María', lastName: 'Gómez', office: { name: 'La Paz' } };
    expect(formatEntityLabel('{firstName} {lastName} — {office.name}', row)).toBe('María Gómez — La Paz');
  });
  it('drops missing tokens and collapses spaces', () => {
    expect(formatEntityLabel('{firstName} {missing}', { firstName: 'Ana' })).toBe('Ana');
  });
});

describe('searchEntity', () => {
  it('hits the source url with the search param and returns rows', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ rows: [{ id: '1', firstName: 'Ana' }] }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const source = getEntitySource('beneficiary')!;
    const rows = await searchEntity(source, 'an');
    expect(fetchMock).toHaveBeenCalledWith('/api/beneficiaries?search=an', expect.anything());
    expect(rows).toEqual([{ id: '1', firstName: 'Ana' }]);
  });
  it('returns [] on a non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const rows = await searchEntity(getEntitySource('beneficiary')!, 'x');
    expect(rows).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/entity-sources.test.ts`
Expected: FAIL — cannot resolve `./entity-sources`.

- [ ] **Step 3: Write the implementation**

```ts
export interface EntitySource {
  url: string;          // internal authenticated GET endpoint
  searchParam: string;  // query-string key for the search term
  valueField: string;   // row field stored as the param value (canonical id)
  labelTemplate: string; // human label, e.g. '{firstName} {lastName}'
}

// One place. Add future referenceable entities here — no wizard changes needed.
export const entitySources: Record<string, EntitySource> = {
  beneficiary: {
    url: '/api/beneficiaries',
    searchParam: 'search',
    valueField: 'id',
    labelTemplate: '{firstName} {lastName}',
  },
};

export function getEntitySource(key: string | undefined): EntitySource | null {
  if (!key) return null;
  return entitySources[key] ?? null;
}

function readPath(row: Record<string, unknown>, path: string): unknown {
  return path.trim().split('.').reduce<unknown>(
    (o, k) => (o != null && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
    row,
  );
}

export function formatEntityLabel(template: string, row: Record<string, unknown>): string {
  return template
    .replace(/\{([^}]+)\}/g, (_, path: string) => {
      const v = readPath(row, path);
      return v != null ? String(v) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export async function searchEntity(source: EntitySource, query: string): Promise<Record<string, unknown>[]> {
  const url = `${source.url}?${source.searchParam}=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' } });
  if (!res.ok) return [];
  const data = (await res.json()) as { rows?: unknown[] } | unknown[];
  const rows = Array.isArray(data) ? data : (data.rows ?? []);
  return rows.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object');
}
```

> Note: `GET /api/beneficiaries` returns a paginated object. The helper accepts either `{ rows: [...] }`, a bare array, or any object with a `rows` field; if the beneficiary endpoint uses a different key (e.g. `items`/`data`), adjust `searchEntity` to read that key — verify by calling the endpoint once.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/entity-sources.test.ts`
Expected: PASS.

- [ ] **Step 5: Verify the beneficiary list response shape**

Run: open `apps/web/src/server/services/beneficiary.service.ts` and confirm `listBeneficiariesService` returns rows under `rows` (the field `searchEntity` reads). If it returns `items`/`data`, update `searchEntity` and its test accordingly.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/reports/subscription/entity-sources.ts apps/web/src/components/reports/subscription/entity-sources.test.ts
git commit -m "feat(reports): add entity-source registry for guided param pickers"
```

---

## Task 4: Preview request builder (`preview-request.ts`)

**Files:**
- Create: `apps/web/src/components/reports/subscription/preview-request.ts`
- Test: `apps/web/src/components/reports/subscription/preview-request.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import type { Datasource } from '@ga10/shared';
import { buildPreviewRequest } from './preview-request';

describe('buildPreviewRequest', () => {
  it('maps an internal datasource', () => {
    const ds: Datasource = { id: 'ds1', type: 'internal', queryKey: 'beneficiary-detail' };
    const req = buildPreviewRequest(ds, { id: 'abc' });
    expect(req).toMatchObject({ type: 'internal', queryKey: 'beneficiary-detail', params: { id: 'abc' }, take: 50 });
  });
  it('maps a prisma-query datasource', () => {
    const ds: Datasource = { id: 'ds2', type: 'prisma-query', model: 'beneficiary', where: { status: '{{status}}' } };
    const req = buildPreviewRequest(ds, { status: 'active' });
    expect(req).toMatchObject({ type: 'prisma-query', model: 'beneficiary', where: { status: '{{status}}' }, params: { status: 'active' } });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/preview-request.test.ts`
Expected: FAIL — cannot resolve `./preview-request`.

- [ ] **Step 3: Write the implementation**

```ts
import type { Datasource } from '@ga10/shared';

// Shape accepted by POST /api/reports/datasources/preview.
export interface PreviewRequest {
  type: 'internal' | 'prisma-query' | 'rest-api' | 'graphql';
  queryKey?: string;
  model?: string;
  where?: Record<string, unknown>;
  select?: string[];
  orderBy?: Record<string, 'asc' | 'desc'>;
  take?: number;
  url?: string;
  graphqlQuery?: string;
  params: Record<string, unknown>;
}

// The wizard only ever passes internal/prisma-query/rest-api datasources (static is filtered out).
export function buildPreviewRequest(ds: Datasource, params: Record<string, unknown>): PreviewRequest {
  return {
    type: ds.type as PreviewRequest['type'],
    queryKey: ds.queryKey,
    model: ds.model,
    where: ds.where,
    select: ds.select,
    orderBy: ds.orderBy,
    take: 50,
    url: ds.url,
    graphqlQuery: ds.graphqlQuery,
    params,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/preview-request.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/subscription/preview-request.ts apps/web/src/components/reports/subscription/preview-request.test.ts
git commit -m "feat(reports): add preview-request builder for inline validation"
```

---

## Task 5: Entity param control (`EntityParamControl.tsx`)

**Files:**
- Create: `apps/web/src/components/reports/subscription/controls/EntityParamControl.tsx`
- Test: `apps/web/src/components/reports/subscription/controls/EntityParamControl.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { EntityParamControl } from './EntityParamControl';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('EntityParamControl', () => {
  it('renders an input with the placeholder when no source resolves', () => {
    render(<EntityParamControl source={undefined} value="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText(/buscar/i)).toBeInTheDocument();
  });

  it('shows the selected value label on mount when provided', () => {
    render(<EntityParamControl source="beneficiary" value="abc" selectedLabel="María Gómez" onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('María Gómez')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/controls/EntityParamControl.test.tsx`
Expected: FAIL — cannot resolve `./EntityParamControl`.

- [ ] **Step 3: Write the implementation**

```tsx
'use client';
import { useState } from 'react';
import { AutoComplete, type AutoCompleteCompleteEvent } from 'primereact/autocomplete';
import { getEntitySource, formatEntityLabel, searchEntity } from '../entity-sources';

interface EntityRow extends Record<string, unknown> { __label?: string }

export function EntityParamControl({
  source,
  value,
  selectedLabel,
  onChange,
}: {
  source: string | undefined;
  value: string;                 // canonical id stored in params
  selectedLabel?: string;        // label to show for an already-selected value
  onChange: (value: string) => void;
}) {
  const src = getEntitySource(source);
  // AutoComplete holds either a typed string or a selected row object.
  const [selection, setSelection] = useState<EntityRow | string>(
    value && selectedLabel ? { __label: selectedLabel } : '',
  );
  const [suggestions, setSuggestions] = useState<EntityRow[]>([]);

  const complete = async (e: AutoCompleteCompleteEvent) => {
    if (!src) { setSuggestions([]); return; }
    const rows = await searchEntity(src, e.query);
    setSuggestions(rows.map((r) => ({ ...r, __label: formatEntityLabel(src.labelTemplate, r) })));
  };

  return (
    <AutoComplete
      value={selection}
      suggestions={suggestions}
      completeMethod={(e) => { void complete(e); }}
      field="__label"
      delay={300}
      dropdown={!!src}
      placeholder="Buscar…"
      className="w-full text-sm"
      inputClassName="w-full text-sm"
      onChange={(e) => {
        const v = e.value as EntityRow | string;
        setSelection(v);
        if (v && typeof v === 'object' && src) {
          onChange(String(v[src.valueField] ?? ''));
        } else {
          // user is typing a fresh query → no committed id yet
          onChange('');
        }
      }}
    />
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/controls/EntityParamControl.test.tsx`
Expected: PASS (placeholder renders; selectedLabel shows as the input's display value).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/subscription/controls/EntityParamControl.tsx apps/web/src/components/reports/subscription/controls/EntityParamControl.test.tsx
git commit -m "feat(reports): add entity search param control"
```

---

## Task 6: Date param control (`DateParamControl.tsx`)

**Files:**
- Create: `apps/web/src/components/reports/subscription/controls/DateParamControl.tsx`
- Test: `apps/web/src/components/reports/subscription/controls/DateParamControl.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DYNAMIC_DATE_OPTIONS, DateParamControl } from './DateParamControl';

afterEach(() => { cleanup(); });

describe('DateParamControl', () => {
  it('exposes the dynamic date options with human labels', () => {
    const tokens = DYNAMIC_DATE_OPTIONS.map((o) => o.value);
    expect(tokens).toContain('hoy');
    expect(tokens).toContain('inicio_mes_anterior');
    DYNAMIC_DATE_OPTIONS.forEach((o) => expect(o.label.length).toBeGreaterThan(0));
  });

  it('renders in dynamic mode by default when the value is a token', () => {
    render(<DateParamControl value="inicio_mes_actual" onChange={vi.fn()} />);
    // The dynamic-mode toggle button is present and pressed.
    expect(screen.getByRole('button', { name: /din[aá]mica/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/controls/DateParamControl.test.tsx`
Expected: FAIL — cannot resolve `./DateParamControl`.

- [ ] **Step 3: Write the implementation**

```tsx
'use client';
import { useState } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { SelectButton } from 'primereact/selectbutton';

// value = the stored param string: a dynamic token OR an ISO date (yyyy-mm-dd).
export const DYNAMIC_DATE_OPTIONS: { label: string; value: string }[] = [
  { label: 'Hoy',                          value: 'hoy' },
  { label: 'Ayer',                         value: 'ayer' },
  { label: 'Primer día del mes actual',    value: 'inicio_mes_actual' },
  { label: 'Último día del mes actual',    value: 'fin_mes_actual' },
  { label: 'Primer día del mes anterior',  value: 'inicio_mes_anterior' },
  { label: 'Último día del mes anterior',  value: 'fin_mes_anterior' },
  { label: 'Hace 7 días',                  value: 'hace_7_dias' },
  { label: 'Hace 30 días',                 value: 'hace_30_dias' },
];

const DYNAMIC_TOKENS = new Set(DYNAMIC_DATE_OPTIONS.map((o) => o.value));
type Mode = 'dynamic' | 'fixed';

function isoToDate(v: string): Date | null {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
function dateToIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function DateParamControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const initialMode: Mode = value && !DYNAMIC_TOKENS.has(value) ? 'fixed' : 'dynamic';
  const [mode, setMode] = useState<Mode>(initialMode);

  return (
    <div className="flex flex-col gap-2">
      <SelectButton
        value={mode}
        onChange={(e) => { if (e.value) setMode(e.value as Mode); }}
        options={[
          { label: 'Dinámica', value: 'dynamic' },
          { label: 'Fija',     value: 'fixed' },
        ]}
        className="text-xs"
      />
      {mode === 'dynamic' ? (
        <Dropdown
          value={DYNAMIC_TOKENS.has(value) ? value : ''}
          options={DYNAMIC_DATE_OPTIONS}
          onChange={(e) => onChange((e.value as string) ?? '')}
          placeholder="Elegí un periodo"
          className="w-full text-sm"
        />
      ) : (
        <Calendar
          value={isoToDate(value)}
          onChange={(e) => onChange(e.value instanceof Date ? dateToIso(e.value) : '')}
          dateFormat="yy-mm-dd"
          showIcon
          className="w-full text-sm"
        />
      )}
    </div>
  );
}
```

> SelectButton renders its options as buttons; the test queries the "Dinámica" button by its accessible name.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/controls/DateParamControl.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/subscription/controls/DateParamControl.tsx apps/web/src/components/reports/subscription/controls/DateParamControl.test.tsx
git commit -m "feat(reports): add dynamic/fixed date param control"
```

---

## Task 7: Control dispatcher (`ParamControl.tsx`)

**Files:**
- Create: `apps/web/src/components/reports/subscription/controls/ParamControl.tsx`
- Test: `apps/web/src/components/reports/subscription/controls/ParamControl.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ParameterDef } from '@ga10/shared';
import { ParamControl } from './ParamControl';

afterEach(() => { cleanup(); });
const p = (over: Partial<ParameterDef>): ParameterDef => ({ name: 'x', type: 'string', ...over });

describe('ParamControl', () => {
  it('renders a text input for a plain string param', () => {
    render(<ParamControl param={p({ type: 'string', default: 'hint' })} value="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText('hint')).toBeInTheDocument();
  });

  it('renders the date control (Dinámica/Fija toggle) for a date param', () => {
    render(<ParamControl param={p({ type: 'date' })} value="" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /din[aá]mica/i })).toBeInTheDocument();
  });

  it('renders the entity search for widget=entity', () => {
    render(<ParamControl param={p({ widget: 'entity', source: 'beneficiary' })} value="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText(/buscar/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/controls/ParamControl.test.tsx`
Expected: FAIL — cannot resolve `./ParamControl`.

- [ ] **Step 3: Write the implementation**

```tsx
'use client';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { InputSwitch } from 'primereact/inputswitch';
import { Dropdown } from 'primereact/dropdown';
import type { ParameterDef } from '@ga10/shared';
import { resolveControlKind } from '../param-controls';
import { DateParamControl } from './DateParamControl';
import { EntityParamControl } from './EntityParamControl';

export function ParamControl({
  param,
  value,
  selectedLabel,
  onChange,
}: {
  param: ParameterDef;
  value: string;
  selectedLabel?: string; // for entity controls: label of the already-selected value
  onChange: (value: string) => void;
}) {
  const kind = resolveControlKind(param);
  const placeholder = param.default != null ? String(param.default) : '';

  switch (kind) {
    case 'entity':
      return <EntityParamControl source={param.source} value={value} selectedLabel={selectedLabel} onChange={onChange} />;
    case 'date':
      return <DateParamControl value={value} onChange={onChange} />;
    case 'enum':
      return (
        <Dropdown
          value={value}
          options={param.options ?? []}
          onChange={(e) => onChange((e.value as string) ?? '')}
          placeholder={placeholder}
          showClear={!param.required}
          className="w-full text-sm"
        />
      );
    case 'boolean':
      return <InputSwitch checked={value === 'true'} onChange={(e) => onChange(e.value ? 'true' : 'false')} />;
    case 'number':
      return (
        <InputNumber
          value={value === '' ? null : Number(value)}
          onValueChange={(e) => onChange(e.value == null ? '' : String(e.value))}
          placeholder={placeholder}
          className="w-full text-sm"
          inputClassName="w-full text-sm"
        />
      );
    default:
      return (
        <InputText
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full text-sm"
        />
      );
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/controls/ParamControl.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/subscription/controls/ParamControl.tsx apps/web/src/components/reports/subscription/controls/ParamControl.test.tsx
git commit -m "feat(reports): add param control dispatcher"
```

---

## Task 8: Params step with inline test (`ParamsStep.tsx`)

**Files:**
- Create: `apps/web/src/components/reports/subscription/ParamsStep.tsx`
- Test: `apps/web/src/components/reports/subscription/ParamsStep.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { Datasource, ParameterDef } from '@ga10/shared';
import enMessages from '../../../messages/en.json';
import { ParamsStep } from './ParamsStep';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
beforeEach(() => { vi.useRealTimers(); });

function renderStep(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>,
  );
}

const ds: Datasource = { id: 'ds1', type: 'internal', queryKey: 'beneficiary-detail' };
const idParam: ParameterDef = { name: 'id', type: 'string', required: true, label: 'Beneficiary' };

describe('ParamsStep', () => {
  it('starts in incomplete state and reports invalid', async () => {
    const onValidChange = vi.fn();
    renderStep(
      <ParamsStep datasource={ds} params={[idParam]} values={{ id: '' }} onChange={vi.fn()} onValidChange={onValidChange} />,
    );
    expect(screen.getByText(enMessages.reports.subscriptions.wizard.testIncomplete)).toBeInTheDocument();
    await waitFor(() => expect(onValidChange).toHaveBeenLastCalledWith(false));
  });

  it('runs the preview when required params are complete and enables validity on rows', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ rows: [{ id: 'abc', firstName: 'María' }] }) });
    vi.stubGlobal('fetch', fetchMock);
    const onValidChange = vi.fn();
    renderStep(
      <ParamsStep datasource={ds} params={[idParam]} values={{ id: 'abc' }} onChange={vi.fn()} onValidChange={onValidChange} />,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/reports/datasources/preview', expect.anything()));
    await waitFor(() => expect(onValidChange).toHaveBeenLastCalledWith(true));
  });

  it('reports invalid when the preview returns no rows', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ rows: [] }) }));
    const onValidChange = vi.fn();
    renderStep(
      <ParamsStep datasource={ds} params={[idParam]} values={{ id: 'zzz' }} onChange={vi.fn()} onValidChange={onValidChange} />,
    );
    await waitFor(() => expect(screen.getByText(enMessages.reports.subscriptions.wizard.testEmpty)).toBeInTheDocument());
    expect(onValidChange).toHaveBeenLastCalledWith(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && npx vitest run src/components/reports/subscription/ParamsStep.test.tsx`
Expected: FAIL — cannot resolve `./ParamsStep` (and missing i18n keys; keys are added in Task 10 — if this task runs first, the test asserts on `enMessages...testIncomplete` which won't exist yet, so do Task 10 before Step 4 here, or temporarily inline the literals).

> Ordering note: Task 10 (i18n keys) must be complete before this test passes, because the test reads `enMessages.reports.subscriptions.wizard.testIncomplete`. If executing strictly in order, do Task 10 before Task 8 Step 4.

- [ ] **Step 3: Write the implementation**

```tsx
'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import type { Datasource, ParameterDef } from '@ga10/shared';
import { ParamControl } from './controls/ParamControl';
import { allParamsValid } from './param-controls';
import { buildPreviewRequest } from './preview-request';

type TestStatus = 'incomplete' | 'testing' | 'ok' | 'empty' | 'error';

function PreviewRows({ rows }: { rows: unknown[] }) {
  const sample = rows.slice(0, 5).filter((r): r is Record<string, unknown> => !!r && typeof r === 'object');
  if (sample.length === 0) return null;
  const cols = Object.keys(sample[0]!).slice(0, 6);
  return (
    <div className="overflow-x-auto">
      <table className="text-xs border-collapse">
        <thead>
          <tr>{cols.map((c) => <th key={c} className="border px-2 py-1 text-left text-gray-500">{c}</th>)}</tr>
        </thead>
        <tbody>
          {sample.map((row, i) => (
            <tr key={String(row['id'] ?? i)}>
              {cols.map((c) => <td key={c} className="border px-2 py-1">{String(row[c] ?? '')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ParamsStep({
  datasource,
  params,
  values,
  onChange,
  onValidChange,
}: {
  datasource?: Datasource;
  params: ParameterDef[];
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
  onValidChange: (valid: boolean) => void; // pass a stable setState updater
}) {
  const t = useTranslations('reports.subscriptions.wizard');
  const [status, setStatus] = useState<TestStatus>('incomplete');
  const [rows, setRows] = useState<unknown[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const complete = allParamsValid(params, values);
  const valuesKey = JSON.stringify(values);

  async function runTest() {
    if (!datasource) { setStatus('error'); return; }
    setStatus('testing');
    try {
      const res = await fetch('/api/reports/datasources/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPreviewRequest(datasource, values)),
      });
      if (!res.ok) { setStatus('error'); return; }
      const data = (await res.json()) as { rows?: unknown[] };
      const r = data.rows ?? [];
      setRows(r);
      setStatus(r.length > 0 ? 'ok' : 'empty');
    } catch {
      setStatus('error');
    }
  }

  // Auto-test (debounced) when required params are complete; invalidate on edit.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!complete) { setStatus('incomplete'); return; }
    setStatus('testing');
    timer.current = setTimeout(() => { void runTest(); }, 500);
    return () => { if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valuesKey, complete]);

  // Continue is only allowed after a fresh, successful test.
  useEffect(() => { onValidChange(status === 'ok'); }, [status, onValidChange]);

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {params.length === 0 && <p className="text-xs text-gray-400">{t('noParamsHint')}</p>}
        {params.map((p) => (
          <div key={p.name} className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">
              {p.label ?? p.name}{p.required && <span className="text-red-500"> *</span>}
            </label>
            <ParamControl param={p} value={values[p.name] ?? ''} onChange={(v) => onChange(p.name, v)} />
          </div>
        ))}
      </div>

      <div className="rounded-md border border-gray-200 p-3 text-sm">
        {status === 'incomplete' && <p className="text-gray-400">{t('testIncomplete')}</p>}
        {status === 'testing' && (
          <p className="text-gray-500"><i className="pi pi-spin pi-spinner mr-2" />{t('testRunning')}</p>
        )}
        {status === 'ok' && (
          <div className="space-y-2">
            <p className="text-green-600"><i className="pi pi-check-circle mr-1" />{t('testOk', { count: rows.length })}</p>
            <PreviewRows rows={rows} />
            <Button label={t('testRetry')} text size="small" onClick={() => void runTest()} />
          </div>
        )}
        {status === 'empty' && <p className="text-amber-600">{t('testEmpty')}</p>}
        {status === 'error' && <p className="text-red-600">{t('testError')}</p>}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes** (after Task 10)

Run: `cd apps/web && npx vitest run src/components/reports/subscription/ParamsStep.test.tsx`
Expected: PASS (incomplete state; auto-test fires and enables validity on rows; empty rows keep it invalid).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/subscription/ParamsStep.tsx apps/web/src/components/reports/subscription/ParamsStep.test.tsx
git commit -m "feat(reports): add params step with inline data validation"
```

---

## Task 9: Wire `ParamsStep` into the wizard & simplify storage

**Files:**
- Modify: `apps/web/src/components/reports/subscription/SubscriptionWizard.tsx`

This replaces the param rendering (`DsParamSection`, `FreeKvRows`, `ParamField`, `ValueAutoComplete`, `keyOptions`, `distinctValues`, `sampleRows`, `DYNAMIC_DATE_EXPRESSIONS`, `MAX_SUGGESTIONS`) and the `params`/`setGlobalParam`/`globalParamValue` machinery with the single-slice flat model + `ParamsStep`.

- [ ] **Step 1: Remove the now-unused param helpers**

Delete these top-level blocks from `SubscriptionWizard.tsx`:
- the `DYNAMIC_DATE_EXPRESSIONS` and `MAX_SUGGESTIONS` constants
- `sampleRows`, `keyOptions`, `distinctValues`
- `ValueAutoComplete`, `ParamField`, `DsParamSection`, `FreeKvRows` components

And remove the now-unused imports: `AutoComplete`. Keep `InputText`, `Dropdown`, `Button` (used elsewhere in the wizard).

- [ ] **Step 2: Add the import and replace the params state**

Add near the other imports:

```tsx
import { ParamsStep } from './ParamsStep';
```

Replace the params state and derived helpers. Find:

```tsx
  // Step 1 — Per-datasource Params: Record<dsId, Record<paramName, value>>
  const [params, setParams] = useState<Record<string, Record<string, string>>>({});
```

Replace with:

```tsx
  // Step 1 — flat param values (single datasource per report).
  const [paramValues, setParamValues] = useState<Record<string, string>>({});
  const [paramsValid, setParamsValid] = useState(false);

  const setParamValue = useCallback((name: string, value: string) => {
    setParamValues((prev) => ({ ...prev, [name]: value }));
  }, []);
```

- [ ] **Step 3: Replace the declared-params derived helpers**

Find and DELETE this block (added in an earlier change):

```tsx
  // Params are declared at the report level (the inputs the report requires).
  // They apply to every datasource, so each datasource slice receives the same values.
  const declaredParams: ParameterDef[] = templateDetail?.parameters ?? [];
  // Current value of a report-level param (read from any one datasource slice).
  const globalParamValue = (name: string) => params[datasources[0]?.id ?? '']?.[name] ?? '';
  // Write a report-level param into every datasource slice (ParamsMap shape).
  const setGlobalParam = (name: string, val: string) =>
    setParams((prev) => {
      const next = { ...prev };
      for (const ds of datasources) next[ds.id] = { ...(next[ds.id] ?? {}), [name]: val };
      return next;
    });
```

Replace with:

```tsx
  // Params are declared at the report level (the inputs the report requires).
  const declaredParams: ParameterDef[] = templateDetail?.parameters ?? [];
  const datasource = datasources[0];
```

- [ ] **Step 4: Replace `requiredParamsFilled`/`canAdvance` for step 1**

Find the `requiredParamsFilled` function and the `canAdvance` step-1 branch. Replace the whole `requiredParamsFilled` block with nothing (delete it), and change `canAdvance`:

```tsx
  const canAdvance = () => {
    if (step === 0) return !!templateId;
    if (step === 1) return paramsValid;
    if (step === 3) return !!deliveryEmail || !!webhookUrl;
    return true;
  };
```

- [ ] **Step 5: Replace the step-1 render block**

Find the `{step === 1 && ( ... )}` block and replace its inner content (everything inside the outer `<div className="space-y-3">`) with:

```tsx
      {step === 1 && (
        <div className="space-y-3">
          <p className="text-sm font-medium">{t('paramsLabel')}</p>
          <ParamsStep
            datasource={datasource}
            params={declaredParams}
            values={paramValues}
            onChange={setParamValue}
            onValidChange={setParamsValid}
          />
        </div>
      )}
```

- [ ] **Step 6: Build the single-slice ParamsMap at submit**

In `handleCreate`, replace `params,` in the mutate payload with:

```tsx
      params: datasource ? { [datasource.id]: paramValues } : {},
```

And update the `useCallback` dependency array: replace `params` with `paramValues, datasource`.

- [ ] **Step 7: Type-check and lint**

Run: `cd apps/web && npx tsc --noEmit -p tsconfig.json`
Expected: no new errors in `SubscriptionWizard.tsx`.

Run: `cd apps/web && npx biome check src/components/reports/subscription/SubscriptionWizard.tsx`
Expected: only the pre-existing `noArrayIndexKey` warning on the steps map (unchanged).

- [ ] **Step 8: Manual smoke (optional but recommended)**

Run the app, go to `/reports/subscriptions/new`, pick "Ficha del Beneficiario". Step 2 shows the "Beneficiary" control; Continue is disabled until the inline test returns data.

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/components/reports/subscription/SubscriptionWizard.tsx
git commit -m "feat(reports): wire metadata-driven params step into subscription wizard"
```

---

## Task 10: Add i18n keys

**Files:**
- Modify: `apps/web/messages/en.json`, `es.json`, `pt.json`, `fr.json`, `de.json`, `it.json`, `ar.json`

New keys under `reports.subscriptions.wizard`:

| Key | English | Spanish |
|-----|---------|---------|
| `noParamsHint` | "This report needs no parameters." | "Este reporte no requiere parámetros." |
| `testIncomplete` | "Complete the required fields to test." | "Completá los campos requeridos para probar." |
| `testRunning` | "Testing the report…" | "Probando el reporte…" |
| `testOk` | "Data found ({count})." | "Datos encontrados ({count})." |
| `testEmpty` | "No data found with these parameters." | "No se encontraron datos con estos parámetros." |
| `testError` | "Could not run the test. Check the parameters." | "No se pudo ejecutar la prueba. Revisá los parámetros." |
| `testRetry` | "Test again" | "Probar de nuevo" |

- [ ] **Step 1: Add keys to every locale via the translation skill**

Use the `add-translation-key` skill to add the 7 keys above under `reports.subscriptions.wizard`, propagating to all 7 locale files. For non-en/es locales, the skill provides translations; if it cannot, use the English string as a placeholder value (do not leave the key missing — next-intl throws on missing keys).

- [ ] **Step 2: Verify the keys exist in en.json and es.json**

Run: `cd apps/web && node -e "const m=require('./messages/en.json'); console.log(Object.keys(m.reports.subscriptions.wizard).filter(k=>k.startsWith('test')))"`
Expected: prints `[ 'testIncomplete', 'testRunning', 'testOk', 'testEmpty', 'testError', 'testRetry' ]`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/messages/*.json
git commit -m "i18n(reports): add subscription wizard test-panel keys"
```

---

## Task 11: Activate the entity picker on the ficha template (seed)

**Files:**
- Modify: `apps/web/prisma/seed.ts:1069`

This makes the declared `id` param render as a beneficiary search instead of a text input — demonstrating the metadata-driven path end to end. Degrades gracefully (without it, `id` is a validated text input).

- [ ] **Step 1: Update `idParam`**

Find (line ~1069):

```ts
  const idParam    = [{ name: 'id',       type: 'string', required: true,  label: 'ID del beneficiario' }] as InputJsonValue;
```

Replace with:

```ts
  const idParam    = [{ name: 'id', type: 'string', required: true, label: 'Beneficiario', widget: 'entity', source: 'beneficiary' }] as InputJsonValue;
```

- [ ] **Step 2: Re-seed (dev) and verify**

Run: `cd apps/web && pnpm db:seed` (or the project's seed command).
Expected: seed completes idempotently. In the wizard, the ficha's param now shows a "Buscar…" beneficiary search.

> If re-seeding is undesirable in the current environment, skip Step 2 — the wizard still works (text input fallback) and the picker activates whenever the template's `parameters` carry the `widget`/`source` hint.

- [ ] **Step 3: Commit**

```bash
git add apps/web/prisma/seed.ts
git commit -m "feat(reports): declare beneficiary entity picker on ficha template"
```

---

## Self-Review

**Spec coverage:**
- 5-step wizard structure → Task 9 (wizard wiring). Steps 3-5 (schedule/delivery/confirm) already exist and are unchanged.
- Metadata-driven render → Tasks 2, 7 (`resolveControlKind` + dispatcher).
- Guided controls (enum/boolean/number/date/entity/text) → Tasks 5, 6, 7.
- Inline preview + gate (auto-test, stale invalidation) → Task 8.
- Avoid internal IDs (entity picker, dynamic date labels) → Tasks 5, 6, 11.
- ParameterDef `widget`/`source` (camino A) → Task 1.
- Entity-source registry (extensible, no arbitrary URLs) → Task 3.
- Store only params; ids canonical; dates as tokens; single-slice ParamsMap → Tasks 6, 9.
- i18n for all user-visible strings → Task 10.
- Out of scope: scheduled execution / web-worker boundary → not in any task (intentional).

**Placeholder scan:** No TBD/TODO. All code blocks complete. The only deferred external action is the `add-translation-key` skill in Task 10 (translations for 5 non-en/es locales), with an explicit fallback instruction.

**Type consistency:** `ControlKind` (Task 2) is consumed by `ParamControl` (Task 7). `EntitySource`/`searchEntity`/`formatEntityLabel`/`getEntitySource` (Task 3) are consumed by `EntityParamControl` (Task 5). `buildPreviewRequest`/`PreviewRequest` (Task 4) consumed by `ParamsStep` (Task 8). `ParamsStep` props (`datasource`, `params`, `values`, `onChange`, `onValidChange`) match the wizard call site (Task 9). `paramValues`/`setParamValue`/`paramsValid`/`setParamsValid` names are consistent across Task 9 steps.

**Ordering caveat:** Task 10 (i18n keys) must precede Task 8 Step 4 (the test reads the keys). All other tasks are independent enough to run in listed order.
