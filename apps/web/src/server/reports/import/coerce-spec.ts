// Defensive coercion of raw LLM JSON into the shape `recognizedSpecSchema`
// accepts BEFORE Zod validation. LLMs do not perfectly honor a strict schema:
// vision/refine output drifts (numeric fontWeight like "700", extra style keys
// like letterSpacing/headerBackground, bbox values slightly out of [0,1]). The
// strict schema rejects all of that, surfacing as recognition/refine errors.
// Rebuilding each object with only the allowed keys (and coercing known drift)
// strips the noise so a genuinely-shaped spec validates, while still letting a
// truly malformed spec (bad enum for type/role/size) fail loudly downstream.

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const ALIGN = new Set(['left', 'center', 'right', 'justify']);
const SHAPE_KINDS = new Set(['rectangle', 'ellipse', 'triangle', 'line', 'band']);

function clamp01(n: unknown): number | undefined {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : undefined;
}

function coerceStyle(raw: unknown): Obj | undefined {
  if (!isObj(raw)) return undefined;
  const out: Obj = {};
  if (typeof raw.color === 'string') out.color = raw.color;
  if (typeof raw.fontSize === 'number' && raw.fontSize > 0) out.fontSize = raw.fontSize;
  if (typeof raw.align === 'string' && ALIGN.has(raw.align)) out.align = raw.align;
  // shape fill + border
  if (typeof raw.backgroundColor === 'string') out.backgroundColor = raw.backgroundColor;
  if (typeof raw.borderColor === 'string') out.borderColor = raw.borderColor;
  if (typeof raw.borderWidth === 'number' && raw.borderWidth >= 0) out.borderWidth = raw.borderWidth;
  // fontWeight: schema allows only 'normal' | 'bold'. Map numeric CSS weights
  // (e.g. 700, "400") that the model commonly emits.
  const fw = raw.fontWeight;
  if (fw === 'bold' || fw === 'normal') out.fontWeight = fw;
  else if (fw != null) {
    const n = Number(fw);
    if (Number.isFinite(n)) out.fontWeight = n >= 600 ? 'bold' : 'normal';
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function coerceBlock(raw: unknown, index: number): Obj | null {
  if (!isObj(raw)) return null;
  const bbox = isObj(raw.bbox) ? raw.bbox : {};
  const out: Obj = {
    id: typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `b${index + 1}`,
    type: raw.type,
    bbox: {
      x: clamp01(bbox.x) ?? 0,
      y: clamp01(bbox.y) ?? 0,
      w: clamp01(bbox.w) ?? 0.1,
      h: clamp01(bbox.h) ?? 0.05,
    },
    role: raw.role,
    confidence: clamp01(raw.confidence) ?? 0.5,
  };
  if (typeof raw.text === 'string') out.text = raw.text;
  if (typeof raw.binding === 'string') out.binding = raw.binding;
  if (typeof raw.shape === 'string' && SHAPE_KINDS.has(raw.shape)) out.shape = raw.shape;
  if (typeof raw.rotation === 'number' && Number.isFinite(raw.rotation)) out.rotation = raw.rotation;
  const style = coerceStyle(raw.style);
  if (style) out.style = style;
  return out;
}

function coercePage(raw: unknown): Obj | null {
  if (!isObj(raw)) return null;
  const blocks = Array.isArray(raw.blocks)
    ? raw.blocks.map((b, i) => coerceBlock(b, i)).filter((b): b is Obj => b !== null)
    : [];
  return { size: raw.size, orientation: raw.orientation, blocks };
}

/**
 * Strip/normalize raw LLM JSON to the keys `recognizedSpecSchema` allows.
 * Pure; returns a new value. Non-object input is returned unchanged so the
 * schema produces the real validation error.
 */
export function coerceRecognizedSpec(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  const pages = Array.isArray(raw.pages)
    ? raw.pages.map(coercePage).filter((p): p is Obj => p !== null)
    : raw.pages;
  const palette = isObj(raw.palette)
    ? { primary: raw.palette.primary, secondary: raw.palette.secondary, background: raw.palette.background }
    : raw.palette;
  return {
    pages,
    palette,
    fontFamily: raw.fontFamily,
    detectedVariables: Array.isArray(raw.detectedVariables)
      ? raw.detectedVariables.filter((v) => typeof v === 'string')
      : [],
  };
}
