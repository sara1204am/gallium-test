// Predefined ReportCanvas templates — one or more per registered runner.ts
// data source (beneficiary-list, office-list, dms-stats).
//
// RD-3's GET /api/reports/templates route imports `REPORT_TEMPLATES` from
// this file. Each entry exposes:
//   id          — stable slug, used as the template key for clone operations
//   name        — i18n key (no hardcoded EN strings — display resolved by the client)
//   description — i18n key
//   queryKey    — must match a runner.ts whitelist key
//   canvas      — a valid ReportCanvas (validated at module load; fails fast)
//
// Adding a new template: add an entry to the array, ensure the canvas passes
// `reportCanvasSchema.safeParse`. The test file
// `report-templates.test.ts` asserts every canvas validates at test time.
//
// UX-INT: seed these as report_definition rows with kind='template' so the
// gallery can clone them. That seeding call lives in UX-INT's pass.

import { randomUUID } from 'node:crypto';
import { reportCanvasSchema } from '@ga10/shared';
import type { ReportCanvas } from '@ga10/shared';

// ─── Validation helper (fail-fast at module load) ─────────────────────────────

function validated(canvas: ReportCanvas): ReportCanvas {
  const result = reportCanvasSchema.safeParse(canvas);
  if (!result.success) {
    // Surface the Zod issue clearly at startup rather than silently shipping
    // an invalid template.
    throw new Error(
      `[report-templates] Invalid canvas for schemaVersion ${canvas.schemaVersion}: ${JSON.stringify(result.error.flatten())}`,
    );
  }
  return canvas;
}

// ─── Template entries ────────────────────────────────────────────────────────

/** A single predefined template entry. */
export interface ReportTemplate {
  /** Stable slug — used by clone operations and the gallery filter. */
  id: string;
  /** i18n key for the template display name. */
  name: string;
  /** i18n key for the template description. */
  description: string;
  /** runner.ts whitelist query key this template binds to. */
  queryKey: string;
  /** A validated ReportCanvas ready to clone into a report_definition. */
  canvas: ReportCanvas;
}

// ─── 1. Beneficiary Roster ───────────────────────────────────────────────────

const beneficiaryRosterCanvas: ReportCanvas = validated({
  schemaVersion: 1,
  page: {
    size: 'A4',
    orientation: 'portrait',
    margins: { top: 40, right: 40, bottom: 40, left: 40 },
  },
  dataSources: [
    { id: 'main', queryKey: 'beneficiary-list', params: {} },
  ],
  variables: [
    {
      name: 'totalBeneficiaries',
      expr: { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
      scope: 'report',
    },
  ],
  bands: [
    {
      kind: 'title',
      height: 80,
      elements: [
        {
          id: randomUUID(),
          type: 'label',
          text: 'reports.template.beneficiaryRoster.title',
          x: 0,
          y: 20,
          w: 720,
          h: 40,
          style: { fontSize: 22, fontWeight: 'bold', textAlign: 'center' },
        },
      ],
    },
    {
      kind: 'pageHeader',
      height: 30,
      elements: [],
    },
    {
      kind: 'detail',
      height: 28,
      repeatsOver: 'main',
      elements: [
        {
          id: randomUUID(),
          type: 'table',
          dataSourceId: 'main',
          x: 0,
          y: 0,
          w: 720,
          h: 28,
          columns: [
            { column: 'id', header: 'reports.col.id', width: 200 },
            { column: 'firstName', header: 'reports.col.firstName', width: 130 },
            { column: 'lastName', header: 'reports.col.lastName', width: 130 },
            { column: 'email', header: 'reports.col.email', width: 160 },
            { column: 'status', header: 'reports.col.status', width: 100 },
          ],
        },
      ],
    },
    {
      kind: 'summary',
      height: 60,
      elements: [
        {
          id: randomUUID(),
          type: 'kpi',
          binding: { variable: 'totalBeneficiaries' },
          label: 'reports.kpi.totalBeneficiaries',
          x: 0,
          y: 10,
          w: 200,
          h: 40,
          style: { fontSize: 16, fontWeight: 'bold' },
        },
      ],
    },
    {
      kind: 'pageFooter',
      height: 30,
      elements: [
        {
          id: randomUUID(),
          type: 'label',
          text: 'reports.footer.generatedAt',
          x: 0,
          y: 8,
          w: 720,
          h: 20,
          style: { fontSize: 10, textAlign: 'right', color: '#666666' },
        },
      ],
    },
  ],
});

// ─── 2. Beneficiary Status Summary (chart) ────────────────────────────────────

const beneficiaryStatusSummaryCanvas: ReportCanvas = validated({
  schemaVersion: 1,
  page: {
    size: 'A4',
    orientation: 'landscape',
    margins: { top: 40, right: 40, bottom: 40, left: 40 },
  },
  dataSources: [
    { id: 'main', queryKey: 'beneficiary-list', params: {} },
  ],
  variables: [
    {
      name: 'totalBeneficiaries',
      expr: { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
      scope: 'report',
    },
  ],
  bands: [
    {
      kind: 'title',
      height: 80,
      elements: [
        {
          id: randomUUID(),
          type: 'label',
          text: 'reports.template.beneficiaryStatusSummary.title',
          x: 0,
          y: 20,
          w: 1060,
          h: 40,
          style: { fontSize: 22, fontWeight: 'bold', textAlign: 'center' },
        },
      ],
    },
    {
      kind: 'pageHeader',
      height: 30,
      elements: [],
    },
    {
      kind: 'detail',
      height: 280,
      repeatsOver: 'main',
      elements: [
        {
          id: randomUUID(),
          type: 'chart',
          chartType: 'pie',
          dataSourceId: 'main',
          categoryColumn: 'status',
          valueColumns: ['id'],
          title: 'reports.chart.beneficiariesByStatus',
          x: 60,
          y: 10,
          w: 500,
          h: 260,
        },
      ],
    },
    {
      kind: 'summary',
      height: 60,
      elements: [
        {
          id: randomUUID(),
          type: 'kpi',
          binding: { variable: 'totalBeneficiaries' },
          label: 'reports.kpi.totalBeneficiaries',
          x: 0,
          y: 10,
          w: 200,
          h: 40,
          style: { fontSize: 16, fontWeight: 'bold' },
        },
      ],
    },
    {
      kind: 'pageFooter',
      height: 30,
      elements: [
        {
          id: randomUUID(),
          type: 'label',
          text: 'reports.footer.generatedAt',
          x: 0,
          y: 8,
          w: 1060,
          h: 20,
          style: { fontSize: 10, textAlign: 'right', color: '#666666' },
        },
      ],
    },
  ],
});

// ─── 3. Office Directory ──────────────────────────────────────────────────────

const officeDirectoryCanvas: ReportCanvas = validated({
  schemaVersion: 1,
  page: {
    size: 'A4',
    orientation: 'portrait',
    margins: { top: 40, right: 40, bottom: 40, left: 40 },
  },
  dataSources: [
    { id: 'main', queryKey: 'office-list', params: {} },
  ],
  variables: [
    {
      name: 'totalOffices',
      expr: { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
      scope: 'report',
    },
  ],
  bands: [
    {
      kind: 'title',
      height: 80,
      elements: [
        {
          id: randomUUID(),
          type: 'label',
          text: 'reports.template.officeDirectory.title',
          x: 0,
          y: 20,
          w: 720,
          h: 40,
          style: { fontSize: 22, fontWeight: 'bold', textAlign: 'center' },
        },
      ],
    },
    {
      kind: 'pageHeader',
      height: 30,
      elements: [],
    },
    {
      kind: 'detail',
      height: 28,
      repeatsOver: 'main',
      elements: [
        {
          id: randomUUID(),
          type: 'table',
          dataSourceId: 'main',
          x: 0,
          y: 0,
          w: 720,
          h: 28,
          columns: [
            { column: 'name', header: 'reports.col.officeName', width: 260 },
            { column: 'code', header: 'reports.col.officeCode', width: 120 },
            { column: 'active', header: 'reports.col.active', width: 100 },
            { column: 'createdAt', header: 'reports.col.createdAt', width: 140 },
          ],
        },
      ],
    },
    {
      kind: 'summary',
      height: 60,
      elements: [
        {
          id: randomUUID(),
          type: 'kpi',
          binding: { variable: 'totalOffices' },
          label: 'reports.kpi.totalOffices',
          x: 0,
          y: 10,
          w: 200,
          h: 40,
          style: { fontSize: 16, fontWeight: 'bold' },
        },
      ],
    },
    {
      kind: 'pageFooter',
      height: 30,
      elements: [
        {
          id: randomUUID(),
          type: 'label',
          text: 'reports.footer.generatedAt',
          x: 0,
          y: 8,
          w: 720,
          h: 20,
          style: { fontSize: 10, textAlign: 'right', color: '#666666' },
        },
      ],
    },
  ],
});

// ─── 4. DMS Activity Summary ──────────────────────────────────────────────────

const dmsActivitySummaryCanvas: ReportCanvas = validated({
  schemaVersion: 1,
  page: {
    size: 'A4',
    orientation: 'landscape',
    margins: { top: 40, right: 40, bottom: 40, left: 40 },
  },
  dataSources: [
    { id: 'main', queryKey: 'dms-stats', params: {} },
  ],
  variables: [
    {
      name: 'totalDocuments',
      expr: { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
      scope: 'report',
    },
  ],
  bands: [
    {
      kind: 'title',
      height: 80,
      elements: [
        {
          id: randomUUID(),
          type: 'label',
          text: 'reports.template.dmsActivitySummary.title',
          x: 0,
          y: 20,
          w: 1060,
          h: 40,
          style: { fontSize: 22, fontWeight: 'bold', textAlign: 'center' },
        },
      ],
    },
    {
      kind: 'pageHeader',
      height: 30,
      elements: [],
    },
    {
      kind: 'detail',
      height: 28,
      repeatsOver: 'main',
      elements: [
        {
          id: randomUUID(),
          type: 'table',
          dataSourceId: 'main',
          x: 0,
          y: 0,
          w: 1060,
          h: 28,
          columns: [
            { column: 'name', header: 'reports.col.docName', width: 280 },
            { column: 'category', header: 'reports.col.category', width: 160 },
            { column: 'fileName', header: 'reports.col.fileName', width: 260 },
            { column: 'mime', header: 'reports.col.mimeType', width: 160 },
            { column: 'sizeMb', header: 'reports.col.sizeMb', width: 100 },
            { column: 'createdAt', header: 'reports.col.createdAt', width: 100 },
          ],
        },
      ],
    },
    {
      kind: 'summary',
      height: 60,
      elements: [
        {
          id: randomUUID(),
          type: 'kpi',
          binding: { variable: 'totalDocuments' },
          label: 'reports.kpi.totalDocuments',
          x: 0,
          y: 10,
          w: 220,
          h: 40,
          style: { fontSize: 16, fontWeight: 'bold' },
        },
      ],
    },
    {
      kind: 'pageFooter',
      height: 30,
      elements: [
        {
          id: randomUUID(),
          type: 'label',
          text: 'reports.footer.generatedAt',
          x: 0,
          y: 8,
          w: 1060,
          h: 20,
          style: { fontSize: 10, textAlign: 'right', color: '#666666' },
        },
      ],
    },
  ],
});

// ─── Registry ─────────────────────────────────────────────────────────────────

/**
 * All predefined report templates.
 * Imported by RD-3's GET /api/reports/templates route.
 *
 * Shape: `{ id, name, description, queryKey, canvas: ReportCanvas }[]`
 * Every canvas is validated against `reportCanvasSchema` at module-load time.
 */
export const REPORT_TEMPLATES: ReportTemplate[] = [
  {
    id: 'beneficiary-roster',
    name: 'reports.template.beneficiaryRoster.name',
    description: 'reports.template.beneficiaryRoster.description',
    queryKey: 'beneficiary-list',
    canvas: beneficiaryRosterCanvas,
  },
  {
    id: 'beneficiary-status-summary',
    name: 'reports.template.beneficiaryStatusSummary.name',
    description: 'reports.template.beneficiaryStatusSummary.description',
    queryKey: 'beneficiary-list',
    canvas: beneficiaryStatusSummaryCanvas,
  },
  {
    id: 'office-directory',
    name: 'reports.template.officeDirectory.name',
    description: 'reports.template.officeDirectory.description',
    queryKey: 'office-list',
    canvas: officeDirectoryCanvas,
  },
  {
    id: 'dms-activity-summary',
    name: 'reports.template.dmsActivitySummary.name',
    description: 'reports.template.dmsActivitySummary.description',
    queryKey: 'dms-stats',
    canvas: dmsActivitySummaryCanvas,
  },
];
