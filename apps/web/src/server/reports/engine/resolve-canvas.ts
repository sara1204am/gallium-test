import { evalElementFormula, type CanvasElement, type CanvasState, type CanvasZone } from '@ga10/shared';
import { resolveElementFormulas, type FormulaContext } from '../formula/engine';
import { resolveSystemTokens, type SystemContext } from '../formula/functions';

// Render pre-pass (finding P1-5). Before either engine renders, this walks the
// canvas and:
//   1. evaluates each element's `formula` (the field both engines ignored, so the
//      formula engine was dead code) and bakes the computed value into props.text;
//   2. resolves SYSTEM `{{token}}`s (currentUser.*, currentDate, reportId,
//      verifyUrl, …) inside string props, leaving per-row data bindings
//      (`{{beneficiary.name}}`) for the renderer to fill from each datasource row.
//
// Producing a render-ready canvas here keeps the formula/system logic in ONE
// place (apps/web) and lets BOTH the @react-pdf frontend engine and the shared
// HTML backend renderer (worker) consume it without importing the AI-aware engine.

export interface CanvasRenderContext {
  system: SystemContext;
  /** Resolved datasource rows keyed by datasource id. */
  data: Record<string, unknown[]>;
}

// String props that may carry tokens worth resolving at pre-pass time.
const TOKEN_PROPS = ['text', 'content', 'value', 'url', 'src'] as const;

function rowsFor(el: CanvasElement, data: Record<string, unknown[]>): Record<string, unknown>[] {
  const dsId = el.props['datasourceId'] as string | undefined;
  const rows = dsId ? data[dsId] : undefined;
  return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
}

async function resolveElement(
  el: CanvasElement,
  ctx: CanvasRenderContext,
): Promise<CanvasElement> {
  const rows = rowsFor(el, ctx.data);
  const formulaCtx: FormulaContext = { system: ctx.system, data: rows[0] ?? {}, rows };

  let next: CanvasElement = el;

  // 1. Evaluate the element formula (if any) into props.text. Binding is cleared
  //    so the renderer shows the computed value rather than the raw bound field.
  //    The shared, eval-free evaluator handles aggregates (SUM/AVG/… with the
  //    `ds.field` alias the UI emits) and {{field}} arithmetic so the PDF matches
  //    the live preview EXACTLY; only system tokens / formula.js / AI fall back to
  //    the async server engine.
  if (el.formula) {
    const shared = evalElementFormula(el.formula, rows);
    const value = shared
      ? shared.value
      : (await resolveElementFormulas(el.formula, el.binding, formulaCtx)).value;
    // Bake into BOTH props.text (text element) and props.value (number/qr/barcode),
    // so the formula result reaches whichever prop each renderer reads. `value` is
    // kept raw (not stringified) so the number element still formats it.
    next = {
      ...next,
      binding: undefined,
      props: { ...next.props, text: value != null ? String(value) : '', value: value ?? '' },
    };
  }

  // 2. Resolve system tokens in string props (data tokens are left for the renderer).
  const props = { ...next.props };
  for (const key of TOKEN_PROPS) {
    const v = props[key];
    if (typeof v === 'string' && v.includes('{{')) {
      props[key] = resolveSystemTokens(v, ctx.system);
    }
  }

  // 3. Recurse into conditional children.
  const children = props['children'];
  if (Array.isArray(children)) {
    props['children'] = await Promise.all(
      (children as CanvasElement[]).map((child) => resolveElement(child, ctx)),
    );
  }

  return { ...next, props };
}

async function resolveZone(
  zone: CanvasZone | undefined,
  ctx: CanvasRenderContext,
): Promise<CanvasZone | undefined> {
  if (!zone) return zone;
  return { ...zone, elements: await Promise.all(zone.elements.map((el) => resolveElement(el, ctx))) };
}

/**
 * Return a render-ready copy of `canvas` with formulas evaluated and system
 * tokens resolved. Pure w.r.t. the input (does not mutate it).
 */
export async function resolveCanvasForRender(
  canvas: CanvasState,
  ctx: CanvasRenderContext,
): Promise<CanvasState> {
  const pages = await Promise.all(
    canvas.pages.map(async (page) => ({
      ...page,
      elements: await Promise.all(page.elements.map((el) => resolveElement(el, ctx))),
    })),
  );
  return {
    ...canvas,
    pages,
    header: await resolveZone(canvas.header, ctx),
    footer: await resolveZone(canvas.footer, ctx),
  };
}
