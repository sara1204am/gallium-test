// Shared test harness for Report Designer (RD-2) RTL component tests.
//
// Wraps a component with NextIntlClientProvider (real `en` messages) so the
// `useTranslations()` calls in the renderers / editors resolve. Mock elements
// are built through the `@ga10/shared` Zod schemas so they cannot drift from
// the UX-0 contract.

import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, type RenderResult } from '@testing-library/react';

import {
  chartElementSchema,
  imageElementSchema,
  kpiElementSchema,
  labelElementSchema,
  pageBreakElementSchema,
  reportFieldElementSchema,
  shapeElementSchema,
  subreportElementSchema,
  tableElementSchema,
  type ChartElement,
  type ColumnMeta,
  type ImageElement,
  type KpiElement,
  type LabelElement,
  type PageBreakElement,
  type ReportFieldElement,
  type ShapeElement,
  type SubreportElement,
  type TableElement,
  type Variable,
} from '@ga10/shared';

import enMessages from '../../../../../messages/en.json';
import type {
  ElementRenderData,
  InspectorDataSource,
} from '../types';

// Vitest runs with `globals: false`; RTL's automatic cleanup is not wired, so
// unmount after every test to stop renders leaking between cases.
afterEach(() => {
  cleanup();
});

/** Render a component inside the next-intl provider with real `en` messages. */
export function renderWithIntl(ui: ReactElement): RenderResult {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {children}
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

// ─── Geometry base ───────────────────────────────────────────────────────────

const BOX = { x: 10, y: 10, w: 200, h: 40 } as const;
const ID = '11111111-1111-4111-8111-111111111111';

// ─── Schema-validated element factories ──────────────────────────────────────

export function makeLabelElement(
  overrides: Partial<LabelElement> = {},
): LabelElement {
  return labelElementSchema.parse({
    ...BOX,
    id: ID,
    type: 'label',
    text: 'Hello report',
    ...overrides,
  }) as LabelElement;
}

export function makeFieldElement(
  overrides: Partial<ReportFieldElement> = {},
): ReportFieldElement {
  return reportFieldElementSchema.parse({
    ...BOX,
    id: ID,
    type: 'field',
    binding: { dataSourceId: 'main', column: 'full_name' },
    ...overrides,
  }) as ReportFieldElement;
}

export function makeTableElement(
  overrides: Partial<TableElement> = {},
): TableElement {
  return tableElementSchema.parse({
    ...BOX,
    w: 400,
    h: 200,
    id: ID,
    type: 'table',
    dataSourceId: 'main',
    columns: [
      { column: 'full_name', header: 'Name' },
      { column: 'amount', header: 'Amount', align: 'right' },
    ],
    ...overrides,
  }) as TableElement;
}

export function makeChartElement(
  overrides: Partial<ChartElement> = {},
): ChartElement {
  return chartElementSchema.parse({
    ...BOX,
    w: 320,
    h: 240,
    id: ID,
    type: 'chart',
    chartType: 'bar',
    dataSourceId: 'main',
    categoryColumn: 'office',
    valueColumns: ['amount'],
    ...overrides,
  }) as ChartElement;
}

export function makeKpiElement(
  overrides: Partial<KpiElement> = {},
): KpiElement {
  return kpiElementSchema.parse({
    ...BOX,
    w: 160,
    h: 100,
    id: ID,
    type: 'kpi',
    binding: { variable: 'total' },
    label: 'Total',
    ...overrides,
  }) as KpiElement;
}

export function makeImageElement(
  overrides: Partial<ImageElement> = {},
): ImageElement {
  return imageElementSchema.parse({
    ...BOX,
    id: ID,
    type: 'image',
    assetKey: 'report-designer/logo.png',
    ...overrides,
  }) as ImageElement;
}

export function makeShapeElement(
  overrides: Partial<ShapeElement> = {},
): ShapeElement {
  return shapeElementSchema.parse({
    ...BOX,
    id: ID,
    type: 'shape',
    shape: 'rectangle',
    ...overrides,
  }) as ShapeElement;
}

export function makeSubreportElement(
  overrides: Partial<SubreportElement> = {},
): SubreportElement {
  return subreportElementSchema.parse({
    ...BOX,
    id: ID,
    type: 'subreport',
    reportDefinitionId: 'rep-99',
    ...overrides,
  }) as SubreportElement;
}

export function makePageBreakElement(
  overrides: Partial<PageBreakElement> = {},
): PageBreakElement {
  return pageBreakElementSchema.parse({
    ...BOX,
    h: 0,
    id: ID,
    type: 'pageBreak',
    ...overrides,
  }) as PageBreakElement;
}

// ─── Render-data + inspector-context factories ───────────────────────────────

/** Column metadata for the `main` data source used across the tests. */
export const MAIN_COLUMNS: ColumnMeta[] = [
  { key: 'full_name', label: 'Full name', dataType: 'string' },
  { key: 'office', label: 'Office', dataType: 'string' },
  { key: 'amount', label: 'Amount', dataType: 'currency', aggregatable: true },
  { key: 'photo', label: 'Photo', dataType: 'imageUrl' },
];

/** A fully-populated render-data object for the `main` data source. */
export function makeRenderData(
  overrides: Partial<ElementRenderData> = {},
): ElementRenderData {
  return {
    rowsByDataSource: {
      main: [
        { full_name: 'Ada Lovelace', office: 'HQ', amount: 1200, photo: 'p1.png' },
        { full_name: 'Alan Turing', office: 'HQ', amount: 800, photo: 'p2.png' },
        { full_name: 'Grace Hopper', office: 'Field', amount: 1500, photo: 'p3.png' },
      ],
    },
    variableValues: { total: 3 },
    columnsByDataSource: { main: MAIN_COLUMNS },
    ...overrides,
  };
}

/** The `main` data source as the inspector pickers see it. */
export function makeInspectorDataSource(): InspectorDataSource {
  return { id: 'main', queryKey: 'beneficiary-list', columns: MAIN_COLUMNS };
}

/** A canvas variable used by the binding / expression tests. */
export function makeVariable(overrides: Partial<Variable> = {}): Variable {
  return {
    name: 'total',
    expr: { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
    scope: 'report',
    ...overrides,
  };
}
