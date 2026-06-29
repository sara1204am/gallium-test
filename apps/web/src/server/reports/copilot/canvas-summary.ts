import type { CanvasElement, CanvasState } from '@ga10/shared';

// A compact, token-cheap description of the current canvas for the copilot prompt.
// The AI needs element ids + types + positions + the few props that matter to
// target edits — not the full CanvasState. Keeps the prompt small and focused.

interface ElementSummary {
  id: string;
  zone: 'page' | 'header' | 'footer';
  type: string;
  box: [number, number, number, number]; // x,y,w,h
  text?: string;
  binding?: string;
  datasourceId?: string;
  chartType?: string;
  role?: string; // semantic tag (e.g. 'kpi') — lets the AI target "los kpi"
  bg?: string;   // current background fill — lets the AI target "el fondo"
  // Table/pivot columns (compact) — lets the AI color cells per column ("bg" is the
  // current per-column backgroundColor; the AI must WRITE it as "backgroundColor").
  columns?: Array<{ field: string; header: string; width?: number; bg?: string }>;
}

function summarizeElement(el: CanvasElement, zone: ElementSummary['zone']): ElementSummary {
  const s: ElementSummary = {
    id: el.id, zone, type: el.type,
    box: [Math.round(el.x), Math.round(el.y), Math.round(el.w), Math.round(el.h)],
  };
  const content = el.props['content'] ?? el.props['text'];
  if (typeof content === 'string') s.text = content.slice(0, 60);
  if (el.binding) s.binding = el.binding;
  if (typeof el.props['datasourceId'] === 'string') s.datasourceId = el.props['datasourceId'] as string;
  if (typeof el.props['chartType'] === 'string') s.chartType = el.props['chartType'] as string;
  if (typeof el.props['role'] === 'string') s.role = el.props['role'] as string;
  const bg = el.style?.['backgroundColor'];
  if (typeof bg === 'string') s.bg = bg;
  if ((el.type === 'table' || el.type === 'pivot') && Array.isArray(el.props['columns'])) {
    s.columns = (el.props['columns'] as Record<string, unknown>[]).slice(0, 20).map((c) => ({
      field: String(c['field'] ?? c['key'] ?? ''),
      header: String(c['header'] ?? c['label'] ?? ''),
      ...(typeof c['width'] === 'number' ? { width: c['width'] as number } : {}),
      ...(typeof c['backgroundColor'] === 'string' ? { bg: c['backgroundColor'] as string } : {}),
    }));
  }
  return s;
}

export function summarizeCanvas(canvas: CanvasState): {
  page: { size: string; orientation: string };
  theme?: { primaryColor: string; fontFamily: string };
  datasources: string[];
  elements: ElementSummary[];
} {
  const page = canvas.pages.find((p) => p.id === canvas.selectedPageId) ?? canvas.pages[0];
  const elements: ElementSummary[] = [
    ...(page?.elements ?? []).map((e) => summarizeElement(e, 'page')),
    ...(canvas.header?.elements ?? []).map((e) => summarizeElement(e, 'header')),
    ...(canvas.footer?.elements ?? []).map((e) => summarizeElement(e, 'footer')),
  ];
  // Distinct datasource ids already on the canvas — a NEW chart/table must reuse
  // one of these (a data element with no datasource renders empty).
  const datasources = [...new Set(elements.map((e) => e.datasourceId).filter((d): d is string => !!d))];
  return {
    page: { size: page?.size ?? 'A4', orientation: page?.orientation ?? 'portrait' },
    theme: canvas.theme,
    datasources,
    elements,
  };
}
