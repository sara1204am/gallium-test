import { z } from 'zod';
import type { CanvasElement, CanvasState } from '@ga10/shared';
import type { AiAspect, AiChange } from '@/lib/reports/ai-impact';

// Canvas copilot operations (brief: iterative NL editing without losing prior
// work). The AI returns a list of VALIDATED operations referencing existing
// element ids; a deterministic applier merges them onto the current CanvasState.
// Nothing the AI doesn't mention is touched — that's what preserves the user's
// work. Unknown ids are skipped (reported), never throw.

// NOTE: these inner schemas intentionally do NOT use `.strict()`. The AI commonly
// emits extra keys (an `id`, a `rotation`, a style like `fontFamily`/`lineHeight`),
// and a strict schema would reject the WHOLE command with a 500 ("no se pudo
// aplicar el comando"). Zod's default behaviour STRIPS unknown keys, so we keep
// the known/typed fields and drop the rest — the applier only reads known fields.
const elementStyleSchema = z.object({
  fontSize: z.number().optional(),
  fontWeight: z.enum(['normal', 'bold']).optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  color: z.string().optional(),
  backgroundColor: z.string().optional(),
  textAlign: z.enum(['left', 'center', 'right', 'justify']).optional(),
  borderWidth: z.number().optional(),
  borderColor: z.string().optional(),
  borderRadius: z.number().optional(),
  padding: z.number().optional(),
});

// A partial element patch. props/style MERGE; scalar fields REPLACE.
const elementPatchSchema = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  w: z.number().optional(),
  h: z.number().optional(),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
  binding: z.string().nullable().optional(),
  props: z.record(z.unknown()).optional(),
  style: elementStyleSchema.optional(),
});

const newElementSchema = z.object({
  type: z.enum(['text', 'number', 'table', 'chart', 'qr', 'signature', 'page-number', 'image', 'shape', 'barcode', 'conditional']),
  x: z.number(), y: z.number(), w: z.number(), h: z.number(),
  props: z.record(z.unknown()).default({}),
  style: elementStyleSchema.optional(),
  binding: z.string().optional(),
});

export const canvasOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('update'), id: z.string().min(1), patch: elementPatchSchema }),
  z.object({ op: z.literal('remove'), id: z.string().min(1) }),
  z.object({ op: z.literal('add'), element: newElementSchema, zone: z.enum(['page', 'header', 'footer']).default('page') }),
  z.object({ op: z.literal('setTheme'), patch: z.object({ primaryColor: z.string().optional(), fontFamily: z.string().optional() }) }),
]);
export type CanvasOp = z.infer<typeof canvasOpSchema>;

// Lenient on extra top-level keys (the AI sometimes adds an `explanation`/`notes`).
export const canvasOpsSchema = z.object({ ops: z.array(canvasOpSchema).max(50) });

export interface ApplyResult {
  canvas: CanvasState;
  applied: number;
  skipped: Array<{ op: string; id?: string; reason: string }>;
  /** A readable change per applied op (changes.length === applied). */
  changes: AiChange[];
}

/** Derive which facets an update patch touched, for a readable summary. */
function patchAspects(patch: z.infer<typeof elementPatchSchema>): AiAspect[] {
  const a: AiAspect[] = [];
  if (patch.x != null || patch.y != null) a.push('position');
  if (patch.w != null || patch.h != null) a.push('size');
  if (patch.style?.color || patch.style?.backgroundColor) a.push('color');
  if (patch.style?.fontSize != null || patch.style?.fontWeight || patch.style?.fontStyle) a.push('font');
  if (patch.props && ('content' in patch.props || 'text' in patch.props)) a.push('text');
  if (patch.visible != null) a.push('visibility');
  if (patch.props && Object.keys(patch.props).some((k) => k !== 'content' && k !== 'text')) a.push('props');
  return a;
}

type Zone = 'page' | 'header' | 'footer';

/** Locate an element by id across the current page + header/footer zones. */
function findZone(canvas: CanvasState, id: string): Zone | null {
  const page = canvas.pages.find((p) => p.id === canvas.selectedPageId) ?? canvas.pages[0];
  if (page?.elements.some((e) => e.id === id)) return 'page';
  if (canvas.header?.elements.some((e) => e.id === id)) return 'header';
  if (canvas.footer?.elements.some((e) => e.id === id)) return 'footer';
  return null;
}

function mapZone(canvas: CanvasState, zone: Zone, fn: (els: CanvasElement[]) => CanvasElement[]): CanvasState {
  if (zone === 'page') {
    const targetId = canvas.selectedPageId ?? canvas.pages[0]?.id;
    return { ...canvas, pages: canvas.pages.map((p) => (p.id === targetId ? { ...p, elements: fn(p.elements) } : p)) };
  }
  const z = canvas[zone] ?? { enabled: true, height: zone === 'header' ? 50 : 30, elements: [] };
  return { ...canvas, [zone]: { ...z, elements: fn(z.elements) } };
}

// The canvas summary surfaces a text element's value under a `text` key, so the
// AI tends to write `props.text`. The canonical designer prop is `props.content`
// (that's what the canvas + live preview read), while the render engines accept
// both. Fold a freshly-authored `text` into `content` for text elements so the
// designer/preview show it — otherwise the text was invisible until generation.
function normalizeTextProps(type: string, props: Record<string, unknown>): Record<string, unknown> {
  if (type !== 'text' || typeof props['text'] !== 'string') return props;
  const next = { ...props };
  next['content'] = next['text'];
  delete next['text'];
  return next;
}

/** Read the element list of a zone (current page / header / footer). */
function zoneElements(canvas: CanvasState, zone: Zone): CanvasElement[] {
  if (zone === 'page') {
    const p = canvas.pages.find((pp) => pp.id === canvas.selectedPageId) ?? canvas.pages[0];
    return p?.elements ?? [];
  }
  return canvas[zone]?.elements ?? [];
}

// Merge props, with a special case for table/pivot `columns`: merge by field so a
// partial column patch (e.g. only a backgroundColor) keeps each column's existing
// config (format, width, expression, conditionalFormat…) instead of replacing it.
function mergeProps(el: CanvasElement, patchProps: Record<string, unknown>): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...el.props, ...patchProps };
  if (Array.isArray(patchProps['columns']) && Array.isArray(el.props['columns'])) {
    const existing = el.props['columns'] as Record<string, unknown>[];
    const patched = patchProps['columns'] as Record<string, unknown>[];
    const keyOf = (c: Record<string, unknown>) => c['field'] ?? c['key'];
    const patchByField = new Map(patched.map((c) => [keyOf(c), c]));
    const mergedCols = existing.map((c) => {
      const pc = patchByField.get(keyOf(c));
      return pc ? { ...c, ...pc } : c;
    });
    const existingFields = new Set(existing.map(keyOf));
    const added = patched.filter((c) => !existingFields.has(keyOf(c)));
    merged['columns'] = [...mergedCols, ...added];
  }
  return normalizeTextProps(el.type, merged);
}

function applyPatch(el: CanvasElement, patch: z.infer<typeof elementPatchSchema>): CanvasElement {
  const next: CanvasElement = { ...el };
  if (patch.x != null) next.x = patch.x;
  if (patch.y != null) next.y = patch.y;
  if (patch.w != null) next.w = patch.w;
  if (patch.h != null) next.h = patch.h;
  if (patch.visible != null) next.visible = patch.visible;
  if (patch.locked != null) next.locked = patch.locked;
  if (patch.binding !== undefined) next.binding = patch.binding ?? undefined;
  if (patch.props) next.props = mergeProps(el, patch.props);
  if (patch.style) next.style = { ...el.style, ...patch.style };
  return next;
}

let addCounter = 0;

/**
 * Apply copilot operations to the canvas. Pure (returns a new CanvasState).
 * Unknown element ids are skipped and reported, never throw — so a partially
 * valid command still applies what it can.
 */
export function applyCanvasOps(canvas: CanvasState, ops: CanvasOp[]): ApplyResult {
  let next = canvas;
  let applied = 0;
  const skipped: ApplyResult['skipped'] = [];
  const changes: AiChange[] = [];

  for (const op of ops) {
    if (op.op === 'setTheme') {
      next = { ...next, theme: { primaryColor: '#4f46e5', fontFamily: 'Inter', ...next.theme, ...op.patch } };
      changes.push({ kind: 'theme' });
      applied++;
      continue;
    }
    if (op.op === 'add') {
      const el: CanvasElement = {
        id: `copilot-${Date.now().toString(36)}-${++addCounter}`,
        type: op.element.type, x: op.element.x, y: op.element.y, w: op.element.w, h: op.element.h,
        locked: false, visible: true,
        props: normalizeTextProps(op.element.type, op.element.props),
        style: op.element.style ?? {},
        ...(op.element.binding ? { binding: op.element.binding } : {}),
      };
      next = mapZone(next, op.zone, (els) => [...els, el]);
      changes.push({ kind: 'add', elementType: op.element.type });
      applied++;
      continue;
    }
    // update / remove target an existing element by id.
    const zone = findZone(next, op.id);
    if (!zone) { skipped.push({ op: op.op, id: op.id, reason: 'element_not_found' }); continue; }
    const elementType = zoneElements(next, zone).find((e) => e.id === op.id)?.type;
    if (op.op === 'remove') {
      next = mapZone(next, zone, (els) => els.filter((e) => e.id !== op.id));
      next = { ...next, selectedElementIds: next.selectedElementIds.filter((s) => s !== op.id) };
      changes.push({ kind: 'remove', elementType });
    } else {
      next = mapZone(next, zone, (els) => els.map((e) => (e.id === op.id ? applyPatch(e, op.patch) : e)));
      changes.push({ kind: 'edit', elementType, aspects: patchAspects(op.patch) });
    }
    applied++;
  }

  return { canvas: next, applied, skipped, changes };
}
