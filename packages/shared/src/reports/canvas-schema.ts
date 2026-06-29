import { z } from 'zod';
import type { CanvasState, Datasource } from '../types/reports';

// Runtime validator for the current designer `CanvasState` (types/reports.ts) and a
// tolerant parser for the import/export envelope. Client-safe (pure zod) so both the
// designer (import) and the API route (copilot) can validate the same shape.
//
// NOTE: this is the NEW canvas model (pages/selectedPageId/…), distinct from the
// legacy `reportCanvasSchema` (page/bands/variables) in schemas/report-canvas.ts.
// Sub-schemas are kept as non-exported consts to avoid name clashes with that file.

const styleSchema = z
  .object({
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
  })
  .passthrough();

export const canvasElementSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum([
      'text', 'number', 'table', 'pivot', 'chart', 'qr', 'signature',
      'signature-field', 'page-number', 'image', 'shape', 'barcode', 'conditional',
    ]),
    x: z.number(),
    y: z.number(),
    w: z.number(),
    h: z.number(),
    locked: z.boolean(),
    visible: z.boolean(),
    conditionalExpr: z.string().optional(),
    binding: z.string().optional(),
    formula: z.string().optional(),
    style: styleSchema.optional(),
    props: z.record(z.unknown()),
  })
  .passthrough();

const marginsSchema = z.object({
  top: z.number(), right: z.number(), bottom: z.number(), left: z.number(),
});

const pageSchema = z
  .object({
    id: z.string().min(1),
    size: z.enum(['A4', 'A3', 'A5', 'Letter', 'Legal']),
    orientation: z.enum(['portrait', 'landscape']),
    margins: marginsSchema,
    elements: z.array(canvasElementSchema),
  })
  .passthrough();

const zoneSchema = z
  .object({
    enabled: z.boolean(),
    height: z.number(),
    elements: z.array(canvasElementSchema),
    presetId: z.string().optional(),
  })
  .passthrough();

const themeSchema = z
  .object({
    primaryColor: z.string(),
    fontFamily: z.string(),
    logoUrl: z.string().optional(),
  })
  .passthrough();

export const canvasStateSchema = z
  .object({
    schemaVersion: z.literal(1),
    pages: z.array(pageSchema).min(1),
    selectedPageId: z.string().nullable(),
    selectedElementIds: z.array(z.string()),
    theme: themeSchema.optional(),
    header: zoneSchema.optional(),
    footer: zoneSchema.optional(),
  })
  .passthrough();

// Datasource — lenient: validate id + type, pass the rest (it's serialized data).
export const datasourceSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(['prisma-query', 'rest-api', 'graphql', 'static', 'internal']),
  })
  .passthrough();

/** The export file envelope (tolerant: ignores generator/version/exportedAt/…). */
export const importEnvelopeSchema = z
  .object({
    canvasState: canvasStateSchema,
    datasources: z.array(datasourceSchema).optional(),
  })
  .passthrough();

export type ParseEnvelopeResult =
  | { ok: true; canvasState: CanvasState; datasources: Datasource[] }
  | { ok: false; error: 'invalid_json' | 'unsupported_version' | 'invalid_schema' };

// Upper bound on an imported canvas file. A real export (even a dense multi-page
// design) is well under this; the cap is a defense-in-depth guard so a hostile or
// runaway payload can't force a multi-megabyte `JSON.parse` + Zod walk.
const MAX_IMPORT_CHARS = 4_000_000; // ~4 MB of UTF-16 source text

/**
 * Parse + validate an imported canvas file. Accepts either a full export envelope
 * (`{ canvasState, datasources }`) or a bare `CanvasState`. Never throws.
 */
export function parseEnvelope(text: string): ParseEnvelopeResult {
  if (typeof text !== 'string' || text.length > MAX_IMPORT_CHARS) {
    return { ok: false, error: 'invalid_json' };
  }
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'invalid_json' }; }
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const hasEnvelope = 'canvasState' in obj;
  const cs = (hasEnvelope ? obj['canvasState'] : obj) as Record<string, unknown> | undefined;
  // Friendlier message for a version we don't understand (vs. a generic schema error).
  if (cs && typeof cs === 'object' && 'schemaVersion' in cs && cs['schemaVersion'] !== 1) {
    return { ok: false, error: 'unsupported_version' };
  }
  const parsed = importEnvelopeSchema.safeParse(hasEnvelope ? obj : { canvasState: obj });
  if (!parsed.success) return { ok: false, error: 'invalid_schema' };
  return {
    ok: true,
    canvasState: parsed.data.canvasState as unknown as CanvasState,
    datasources: (parsed.data.datasources ?? []) as unknown as Datasource[],
  };
}
