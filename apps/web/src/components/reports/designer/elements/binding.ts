import type { CanvasElement } from '@ga10/shared';

// Preview/mock data is keyed by datasource id, with each value an array of rows
// (see LivePreviewPanel / the server's resolveTemplateData). An element binds to
// ONE datasource via `props.datasourceId` and reads a field from that
// datasource's FIRST row — mirroring the backend renderer's `resolveText`
// (packages/shared backend-html-renderer.ts). Centralized here so every element
// resolves bindings the same way the real PDF engine does (they previously did
// `mockData[binding]`, looking up a field name in a datasource-id-keyed map →
// always undefined → bound text/qr/image showed no data in the preview).

/** First row of the element's datasource, or `{}` when there is none. */
export function boundRow(
  element: CanvasElement,
  mockData: Record<string, unknown>,
): Record<string, unknown> {
  const dsId = (element.props as { datasourceId?: string }).datasourceId;
  const rows = dsId ? mockData[dsId] : undefined;
  return Array.isArray(rows) && rows[0] && typeof rows[0] === 'object'
    ? (rows[0] as Record<string, unknown>)
    : {};
}
