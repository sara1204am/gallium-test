import { z } from 'zod';

import { pageSizeSchema, pageOrientationSchema, textAlignSchema } from './report-canvas';

// Unified intermediate artifact produced by document recognition (vision or, in
// later phases, text-structuring). Blocks carry NORMALIZED bounding boxes (0..1
// relative to the page) so a deterministic mapper can reproduce the original
// document's spatial layout at any page size. Block `type`s map 1:1 to the
// canvas ElementType (no 'fields'/'page-number' here — those aren't detected).

export const recognizedBlockTypeSchema = z.enum([
  'text',
  'table',
  'image',
  'qr',
  'signature',
  'chart',
  'barcode',
  'shape',
]);
export type RecognizedBlockType = z.infer<typeof recognizedBlockTypeSchema>;

// Geometric kind of a `shape` block. Only meaningful when type === 'shape';
// maps to the designer's shape variants (props.shape).
export const recognizedShapeKindSchema = z.enum(['rectangle', 'ellipse', 'triangle', 'line', 'band']);
export type RecognizedShapeKind = z.infer<typeof recognizedShapeKindSchema>;

const unit = z.number().min(0).max(1);

export const recognizedBboxSchema = z
  .object({
    x: unit,
    y: unit,
    w: unit,
    h: unit,
  })
  .strict();
export type RecognizedBbox = z.infer<typeof recognizedBboxSchema>;

export const recognizedBlockStyleSchema = z
  .object({
    color: z.string().optional(),
    fontSize: z.number().positive().optional(),
    align: textAlignSchema.optional(),
    fontWeight: z.enum(['normal', 'bold']).optional(),
    // Fill + border. Primarily for `shape` blocks (rectangles, bands, dividers),
    // but valid on any block. Optional & backward-compatible.
    backgroundColor: z.string().optional(),
    borderColor: z.string().optional(),
    borderWidth: z.number().nonnegative().optional(),
  })
  .strict();
export type RecognizedBlockStyle = z.infer<typeof recognizedBlockStyleSchema>;

export const recognizedBlockSchema = z
  .object({
    id: z.string().min(1),
    type: recognizedBlockTypeSchema,
    // The geometric kind for `shape` blocks (rectangle | ellipse | triangle | line | band).
    shape: recognizedShapeKindSchema.optional(),
    // Rotation in degrees (clockwise). Only meaningful for `shape` blocks.
    rotation: z.number().optional(),
    bbox: recognizedBboxSchema,
    // `role` is an approximation from document recognition. The three values
    // (header/body/footer) are expanded to canvas bands by a later mapping
    // step — they are NOT a 1:1 canvas mapping (only block `type` is 1:1).
    role: z.enum(['header', 'body', 'footer']),
    text: z.string().optional(),
    binding: z.string().optional(),
    confidence: z.number().min(0).max(1),
    style: recognizedBlockStyleSchema.optional(),
  })
  .strict();
export type RecognizedBlock = z.infer<typeof recognizedBlockSchema>;

export const recognizedPageSchema = z
  .object({
    size: pageSizeSchema,
    orientation: pageOrientationSchema,
    blocks: z.array(recognizedBlockSchema),
  })
  .strict();
export type RecognizedPage = z.infer<typeof recognizedPageSchema>;

export const recognizedPaletteSchema = z
  .object({
    primary: z.string(),
    secondary: z.string(),
    background: z.string(),
  })
  .strict();

export const recognizedSpecSchema = z
  .object({
    pages: z.array(recognizedPageSchema).min(1),
    palette: recognizedPaletteSchema,
    fontFamily: z.string(),
    detectedVariables: z.array(z.string()),
  })
  .strict();
export type RecognizedSpec = z.infer<typeof recognizedSpecSchema>;
