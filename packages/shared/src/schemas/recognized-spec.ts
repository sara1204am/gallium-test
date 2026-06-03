import { z } from 'zod';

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

const unit = z.number().min(0).max(1);

export const recognizedBboxSchema = z.object({
  x: unit,
  y: unit,
  w: unit,
  h: unit,
});

export const recognizedBlockStyleSchema = z.object({
  color: z.string().optional(),
  fontSize: z.number().positive().optional(),
  align: z.enum(['left', 'center', 'right', 'justify']).optional(),
  fontWeight: z.enum(['normal', 'bold']).optional(),
});

export const recognizedBlockSchema = z.object({
  id: z.string().min(1),
  type: recognizedBlockTypeSchema,
  bbox: recognizedBboxSchema,
  role: z.enum(['header', 'body', 'footer']),
  text: z.string().optional(),
  binding: z.string().optional(),
  confidence: z.number().min(0).max(1),
  style: recognizedBlockStyleSchema.optional(),
});
export type RecognizedBlock = z.infer<typeof recognizedBlockSchema>;

export const recognizedPageSchema = z.object({
  size: z.enum(['A4', 'A3', 'A5', 'Letter', 'Legal']),
  orientation: z.enum(['portrait', 'landscape']),
  blocks: z.array(recognizedBlockSchema),
});
export type RecognizedPage = z.infer<typeof recognizedPageSchema>;

export const recognizedSpecSchema = z
  .object({
    pages: z.array(recognizedPageSchema).min(1),
    palette: z.object({
      primary: z.string(),
      secondary: z.string(),
      background: z.string(),
    }),
    fontFamily: z.string(),
    detectedVariables: z.array(z.string()),
  })
  .strict();
export type RecognizedSpec = z.infer<typeof recognizedSpecSchema>;
