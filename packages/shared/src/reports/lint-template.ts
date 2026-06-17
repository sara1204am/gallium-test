// Pre-publish template lint (#3). A pure, deterministic check over a CanvasState
// + its datasources that surfaces the problems that silently break a published
// report: elements positioned off the page, elements overflowing the page edges,
// data elements with no/broken datasource binding, and misconfigured datasources.
//
// Returns structured issues keyed by a stable `code` — the UI maps each code to a
// localized message (no user-facing strings live here); `message` is an English
// fallback for logs and the server 422 payload.
//
// Shared by the designer (inline badge) and the publish server gate, so both agree
// on exactly what blocks a publish (errors) vs. what is advisory (warnings).

import type { CanvasState, Datasource } from '../types/reports';
import { canvasPageSizePx, flattenCanvasElements } from './canvas-elements';

export type LintSeverity = 'error' | 'warning';

export type LintCode =
  | 'element-out-of-page'
  | 'element-overflow'
  | 'missing-datasource'
  | 'broken-datasource'
  | 'empty-datasource'
  | 'missing-binding'
  | 'empty-table';

export interface LintIssue {
  severity: LintSeverity;
  code: LintCode;
  /** English fallback message (UI prefers a localized string keyed by `code`). */
  message: string;
  pageId?: string;
  /** 1-based page index, when the issue is tied to a page. */
  pageNumber?: number;
  elementId?: string;
  elementType?: string;
  datasourceId?: string;
  datasourceName?: string;
}

export interface LintResult {
  issues: LintIssue[];
  errorCount: number;
  warningCount: number;
}

// Sub-point tolerance so hairline rounding never trips the geometry rules.
const EPS = 0.5;

// The AI layout placeholder; normalized to a real datasource id at save time, so
// it must not be reported as a broken reference.
const DS_PLACEHOLDER = '__ds__';

/** Lint a template's canvas against its datasources. Pure — no I/O. */
export function lintCanvas(canvas: CanvasState, datasources: Datasource[]): LintResult {
  const issues: LintIssue[] = [];
  const dsIds = new Set(datasources.map((d) => d.id));

  // ── Geometry: top-level elements, per page ──────────────────────────────
  canvas.pages.forEach((page, idx) => {
    const { width: pw, height: ph } = canvasPageSizePx(page);
    const pageNumber = idx + 1;
    for (const el of page.elements) {
      if (el.visible === false) continue;
      const { x, y, w, h } = el;
      const entirelyOff = x >= pw - EPS || y >= ph - EPS || x + w <= EPS || y + h <= EPS;
      if (entirelyOff) {
        issues.push({
          severity: 'error',
          code: 'element-out-of-page',
          message: `Element is positioned outside page ${pageNumber}.`,
          pageId: page.id,
          pageNumber,
          elementId: el.id,
          elementType: el.type,
        });
        continue;
      }
      const overflows = x < -EPS || y < -EPS || x + w > pw + EPS || y + h > ph + EPS;
      if (overflows) {
        issues.push({
          severity: 'warning',
          code: 'element-overflow',
          message: `Element extends beyond the page ${pageNumber} edges.`,
          pageId: page.id,
          pageNumber,
          elementId: el.id,
          elementType: el.type,
        });
      }
    }
  });

  // ── Datasource configuration health ─────────────────────────────────────
  for (const ds of datasources) {
    const label = ds.name ?? ds.id;
    let severity: LintSeverity | null = null;
    let code: LintCode = 'broken-datasource';
    if (ds.type === 'prisma-query' && !ds.model) severity = 'error';
    else if ((ds.type === 'rest-api' || ds.type === 'graphql') && !ds.url) severity = 'error';
    else if (ds.type === 'internal' && !ds.queryKey) severity = 'error';
    else if (ds.type === 'static' && isEmptyStatic(ds.data)) {
      severity = 'warning';
      code = 'empty-datasource';
    }
    if (severity) {
      issues.push({
        severity,
        code,
        message: `Datasource "${label}" is not fully configured.`,
        datasourceId: ds.id,
        datasourceName: label,
      });
    }
  }

  // ── Element data bindings ───────────────────────────────────────────────
  for (const el of flattenCanvasElements(canvas)) {
    if (el.visible === false) continue;
    const needsData = el.type === 'table' || el.type === 'chart' || !!el.binding;
    const dsId = el.props?.['datasourceId'] as string | undefined;

    if (dsId && dsId !== DS_PLACEHOLDER && !dsIds.has(dsId)) {
      issues.push({
        severity: 'error',
        code: 'broken-datasource',
        message: 'Element references a datasource that no longer exists.',
        elementId: el.id,
        elementType: el.type,
      });
    } else if (needsData) {
      if (datasources.length === 0) {
        issues.push({
          severity: 'error',
          code: 'missing-datasource',
          message: 'Element needs data but no datasource is defined.',
          elementId: el.id,
          elementType: el.type,
        });
      } else if (!dsId && datasources.length > 1) {
        // A single datasource auto-binds at save; with several it is ambiguous.
        issues.push({
          severity: 'warning',
          code: 'missing-binding',
          message: 'Element has no datasource selected.',
          elementId: el.id,
          elementType: el.type,
        });
      }
    }

    if (el.type === 'table') {
      const cols = el.props?.['columns'];
      if (!Array.isArray(cols) || cols.length === 0) {
        issues.push({
          severity: 'warning',
          code: 'empty-table',
          message: 'Table has no columns configured.',
          elementId: el.id,
          elementType: el.type,
        });
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  return { issues, errorCount, warningCount: issues.length - errorCount };
}

function isEmptyStatic(data: unknown): boolean {
  if (data == null) return true;
  if (Array.isArray(data)) return data.length === 0;
  return false;
}
