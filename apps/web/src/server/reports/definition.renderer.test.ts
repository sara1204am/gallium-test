// Renderer round-trip tests (RD-3).
//
// Canvas + mocked data → HTML assertions. No real DB — runQuery is mocked
// via vi.mock so Prisma is never touched.
//
// Coverage targets:
//   • detail-band repetition (once per data row)
//   • expression / variable evaluation in HTML output
//   • title / summary / pageHeader / pageFooter bands
//   • table element column rendering
//   • label {{column}} interpolation
//   • kpi element with variable binding

import { describe, expect, it, vi, beforeEach } from 'vitest';

// Mock runner.ts so no Prisma client is needed.
vi.mock('@/server/reports/runner', () => ({
  runQuery: vi.fn(),
}));

// Mock the report-definition repository so subreport lookups never touch Prisma.
const mockFindDefinitionById = vi.fn();
vi.mock('@/server/repositories/report-definition.repository', () => ({
  findDefinitionById: (...args: unknown[]) => mockFindDefinitionById(...args),
}));

import { runQuery } from '@/server/reports/runner';
import { renderCanvas } from './definition.renderer';
import type { ReportCanvas } from '@ga10/shared';
import { randomUUID } from 'node:crypto';

const mockRunQuery = runQuery as ReturnType<typeof vi.fn>;

// ─── Fake Prisma (never called — runQuery is mocked) ─────────────────────────

// AI: any allowed because we only need a type-compatible stub for the prisma param
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fakePrisma: any = {};

// ─── Minimal canvas builders ──────────────────────────────────────────────────

function makeCanvas(overrides: Partial<ReportCanvas> = {}): ReportCanvas {
  return {
    schemaVersion: 1,
    page: {
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
    },
    dataSources: [{ id: 'ds1', queryKey: 'test-query', params: {} }],
    variables: [],
    bands: [],
    ...overrides,
  };
}

// ─── Detail-band repetition ───────────────────────────────────────────────────

describe('renderCanvas — detail band repetition', () => {
  beforeEach(() => {
    mockRunQuery.mockResolvedValue({
      rows: [
        { firstName: 'Alice', status: 'active' },
        { firstName: 'Bob', status: 'inactive' },
        { firstName: 'Carol', status: 'active' },
      ],
      total: 3,
      generatedAt: '2026-01-01',
    });
  });

  it('repeats the detail band once per data-source row', async () => {
    const canvas = makeCanvas({
      bands: [
        {
          kind: 'detail',
          height: 28,
          repeatsOver: 'ds1',
          elements: [
            {
              id: randomUUID(),
              type: 'label',
              text: '{{firstName}}',
              x: 0, y: 0, w: 200, h: 28,
            },
          ],
        },
      ],
    });

    const html = await renderCanvas(fakePrisma, canvas);
    // Three rows → three detail band divs
    const detailMatches = html.match(/band band-detail band-row-\d+/g);
    expect(detailMatches).toHaveLength(3);
  });

  it('interpolates {{column}} tokens with row values', async () => {
    const canvas = makeCanvas({
      bands: [
        {
          kind: 'detail',
          height: 28,
          repeatsOver: 'ds1',
          elements: [
            {
              id: randomUUID(),
              type: 'label',
              text: '{{firstName}}',
              x: 0, y: 0, w: 200, h: 28,
            },
          ],
        },
      ],
    });

    const html = await renderCanvas(fakePrisma, canvas);
    expect(html).toContain('Alice');
    expect(html).toContain('Bob');
    expect(html).toContain('Carol');
  });

  it('emits an empty body when the data source has no rows', async () => {
    mockRunQuery.mockResolvedValue({ rows: [], total: 0, generatedAt: '' });

    const canvas = makeCanvas({
      bands: [
        {
          kind: 'detail',
          height: 28,
          repeatsOver: 'ds1',
          elements: [
            {
              id: randomUUID(),
              type: 'label',
              text: '{{firstName}}',
              x: 0, y: 0, w: 200, h: 28,
            },
          ],
        },
      ],
    });

    const html = await renderCanvas(fakePrisma, canvas);
    expect(html).not.toContain('band-row-0');
  });
});

// ─── Variable / expression rendering ─────────────────────────────────────────

describe('renderCanvas — variable evaluation in KPI', () => {
  beforeEach(() => {
    mockRunQuery.mockResolvedValue({
      rows: [{ id: '1', amount: 100 }, { id: '2', amount: 200 }],
      total: 2,
      generatedAt: '',
    });
  });

  it('resolves a count variable and renders it in a KPI element', async () => {
    const canvas = makeCanvas({
      variables: [
        {
          name: 'totalCount',
          expr: { kind: 'aggregate', fn: 'count', dataSourceId: 'ds1' },
          scope: 'report',
        },
      ],
      bands: [
        {
          kind: 'summary',
          height: 60,
          elements: [
            {
              id: randomUUID(),
              type: 'kpi',
              binding: { variable: 'totalCount' },
              label: 'Total records',
              x: 0, y: 0, w: 200, h: 60,
            },
          ],
        },
      ],
    });

    const html = await renderCanvas(fakePrisma, canvas);
    // The KPI should render the count value (2)
    expect(html).toContain('>2<');
    expect(html).toContain('Total records');
  });

  it('resolves a sum variable and renders it in a KPI element', async () => {
    const canvas = makeCanvas({
      variables: [
        {
          name: 'totalAmount',
          expr: { kind: 'aggregate', fn: 'sum', dataSourceId: 'ds1', column: 'amount' },
          scope: 'report',
        },
      ],
      bands: [
        {
          kind: 'summary',
          height: 60,
          elements: [
            {
              id: randomUUID(),
              type: 'kpi',
              binding: { variable: 'totalAmount' },
              label: 'Total amount',
              x: 0, y: 0, w: 200, h: 60,
            },
          ],
        },
      ],
    });

    const html = await renderCanvas(fakePrisma, canvas);
    // 100 + 200 = 300
    expect(html).toContain('>300<');
  });
});

// ─── Table element ────────────────────────────────────────────────────────────

describe('renderCanvas — table element', () => {
  beforeEach(() => {
    mockRunQuery.mockResolvedValue({
      rows: [{ name: 'Alice', status: 'active' }, { name: 'Bob', status: 'inactive' }],
      total: 2,
      generatedAt: '',
    });
  });

  it('renders table headers and data rows', async () => {
    const canvas = makeCanvas({
      bands: [
        {
          kind: 'title',
          height: 60,
          elements: [
            {
              id: randomUUID(),
              type: 'table',
              dataSourceId: 'ds1',
              x: 0, y: 0, w: 500, h: 60,
              columns: [
                { column: 'name',   header: 'Name',   width: 200 },
                { column: 'status', header: 'Status', width: 100 },
              ],
            },
          ],
        },
      ],
    });

    const html = await renderCanvas(fakePrisma, canvas);
    expect(html).toContain('<th');
    expect(html).toContain('Name');
    expect(html).toContain('Status');
    expect(html).toContain('Alice');
    expect(html).toContain('inactive');
  });
});

// ─── Standalone HTML structure ────────────────────────────────────────────────

describe('renderCanvas — standalone HTML structure', () => {
  beforeEach(() => {
    mockRunQuery.mockResolvedValue({ rows: [], total: 0, generatedAt: '' });
  });

  it('produces a complete HTML document when standalone:true', async () => {
    const canvas = makeCanvas({ bands: [] });
    const html = await renderCanvas(fakePrisma, canvas, { standalone: true });
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain('<html');
    expect(html).toContain('</html>');
  });

  it('does not wrap in html when standalone:false', async () => {
    const canvas = makeCanvas({ bands: [] });
    const html = await renderCanvas(fakePrisma, canvas, { standalone: false });
    expect(html).not.toContain('<!DOCTYPE');
  });

  it('includes Chart.js script when a chart element is present', async () => {
    const canvas = makeCanvas({
      dataSources: [{ id: 'ds1', queryKey: 'test-query', params: {} }],
      bands: [
        {
          kind: 'title',
          height: 260,
          elements: [
            {
              id: randomUUID(),
              type: 'chart',
              chartType: 'bar',
              dataSourceId: 'ds1',
              categoryColumn: 'name',
              valueColumns: ['amount'],
              x: 0, y: 0, w: 400, h: 260,
            },
          ],
        },
      ],
    });

    const html = await renderCanvas(fakePrisma, canvas);
    expect(html).toContain('chart.js');
  });
});

// ─── HTML-escaping (security) ────────────────────────────────────────────────

describe('renderCanvas — HTML escaping', () => {
  it('escapes XSS payloads in data values', async () => {
    mockRunQuery.mockResolvedValue({
      rows: [{ name: '<script>alert(1)</script>', status: 'active' }],
      total: 1,
      generatedAt: '',
    });

    const canvas = makeCanvas({
      bands: [
        {
          kind: 'detail',
          height: 28,
          repeatsOver: 'ds1',
          elements: [
            {
              id: randomUUID(),
              type: 'label',
              text: '{{name}}',
              x: 0, y: 0, w: 300, h: 28,
            },
          ],
        },
      ],
    });

    const html = await renderCanvas(fakePrisma, canvas);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

// ─── Subreport inline rendering (SD-5) ───────────────────────────────────────

describe('renderCanvas — subreport inline rendering', () => {
  beforeEach(() => {
    mockRunQuery.mockResolvedValue({ rows: [{ name: 'Alice' }], total: 1, generatedAt: '' });
    mockFindDefinitionById.mockReset();
  });

  /** A small child report carrying one identifiable label. */
  function childCanvas(label = 'Child Report'): ReportCanvas {
    return makeCanvas({
      bands: [
        {
          kind: 'title',
          height: 40,
          elements: [
            { id: randomUUID(), type: 'label', text: label, x: 0, y: 0, w: 200, h: 40 },
          ],
        },
      ],
    });
  }

  function withSubreport(reportDefinitionId: string): ReportCanvas {
    return makeCanvas({
      bands: [
        {
          kind: 'title',
          height: 200,
          elements: [
            {
              id: randomUUID(),
              type: 'subreport',
              reportDefinitionId,
              x: 0, y: 0, w: 300, h: 150,
            },
          ],
        },
      ],
    });
  }

  it('renders the referenced report inline', async () => {
    mockFindDefinitionById.mockResolvedValue({ id: 'child-1', canvas: childCanvas() });

    const html = await renderCanvas(fakePrisma, withSubreport('child-1'));

    expect(html).toContain('Child Report');
    expect(mockFindDefinitionById).toHaveBeenCalledWith(fakePrisma, 'child-1');
  });

  it('emits a placeholder when the referenced definition is missing', async () => {
    mockFindDefinitionById.mockResolvedValue(null);

    const html = await renderCanvas(fakePrisma, withSubreport('gone'));

    expect(html).toContain('subreport:gone');
    expect(html).toContain('not rendered');
  });

  it('skips a subreport that references the report itself (cycle guard)', async () => {
    mockFindDefinitionById.mockResolvedValue({ id: 'self', canvas: childCanvas() });

    const html = await renderCanvas(fakePrisma, withSubreport('self'), {
      standalone: true,
      definitionId: 'self',
    });

    expect(html).not.toContain('Child Report');
    expect(html).toContain('not rendered');
    expect(mockFindDefinitionById).not.toHaveBeenCalled();
  });

  it('stops at one level — a subreport nested in a subreport is not rendered', async () => {
    // child-1 itself embeds a `grandchild` subreport.
    const nestedChild = makeCanvas({
      bands: [
        {
          kind: 'title',
          height: 90,
          elements: [
            { id: randomUUID(), type: 'label', text: 'Level One', x: 0, y: 0, w: 200, h: 30 },
            {
              id: randomUUID(),
              type: 'subreport',
              reportDefinitionId: 'grandchild',
              x: 0, y: 40, w: 200, h: 40,
            },
          ],
        },
      ],
    });
    mockFindDefinitionById.mockImplementation((_p: unknown, id: string) =>
      Promise.resolve(
        id === 'child-1'
          ? { id, canvas: nestedChild }
          : { id, canvas: childCanvas('Grandchild Report') },
      ),
    );

    const html = await renderCanvas(fakePrisma, withSubreport('child-1'));

    expect(html).toContain('Level One'); // one level deep — rendered
    expect(html).not.toContain('Grandchild Report'); // second level — not rendered
    expect(mockFindDefinitionById).not.toHaveBeenCalledWith(fakePrisma, 'grandchild');
  });
});
