// Zod schemas for the beneficiary page-wide sticky-notes API (N1–N9).
// Mirrors the prototype's note model: body (≤2000), a closed 6-colour palette,
// and clamped geometry (x/y ≥ 0, w 160–520, h 120–440).
import { z } from 'zod';

export const NOTE_COLORS = ['yellow', 'pink', 'blue', 'green', 'purple', 'orange'] as const;
const colorSchema = z.enum(NOTE_COLORS);

const x = z.number().int().min(0).max(20000);
const y = z.number().int().min(0).max(20000);
const w = z.number().int().min(160).max(520);
const h = z.number().int().min(120).max(440);

export const noteCreateSchema = z
  .object({
    body: z.string().max(2000).default(''),
    color: colorSchema.default('yellow'),
    x: x.default(40),
    y: y.default(40),
    w: w.default(230),
    h: h.default(165),
  })
  .strict();
export type NoteCreateInput = z.infer<typeof noteCreateSchema>;

export const noteUpdateSchema = z
  .object({
    body: z.string().max(2000).optional(),
    color: colorSchema.optional(),
    x: x.optional(),
    y: y.optional(),
    w: w.optional(),
    h: h.optional(),
    // Bring-to-front bumps zIndex; the service clamps it to MAX+1 server-side,
    // so the client only signals intent with any non-negative number.
    zIndex: z.number().int().min(0).max(1_000_000).optional(),
  })
  .strict()
  .refine((o) => Object.keys(o).length > 0, { message: 'empty_update' });
export type NoteUpdateInput = z.infer<typeof noteUpdateSchema>;

// N9: coalesced multi-note drag — persist many positions in one transaction.
export const noteBulkPositionSchema = z
  .object({
    notes: z
      .array(z.object({ id: z.string().min(1).max(50), x, y, w: w.optional(), h: h.optional() }).strict())
      .min(1)
      .max(100),
  })
  .strict();
export type NoteBulkPositionInput = z.infer<typeof noteBulkPositionSchema>;
