import { z } from 'zod';

export const systemPrompt = `
Report layout AI. Output ONE valid JSON object (CanvasState). A4 portrait: 595×842 pt, margins 40 pt, printable X=40–555 Y=40–802. Header zone Y=0–50, footer zone Y=0–30.

rowMode:
- "multiple": MUST include table (datasourceId="__ds__") and/or chart. Columns map dataset fields.
- "single": MUST use text elements with binding="fieldKey". NO table/chart.

Every element: {"id":"str","type":"...","x":n,"y":n,"w":n,"h":n,"locked":false,"visible":true,"props":{...},"style":{...}}
Props per type:
- text: {"content":"str"} + optional binding:"fieldKey"
- table: {"columns":[{"field":"k","header":"L","width":n,"format":"text|number|currency|date"}],"datasourceId":"__ds__","striped":true,"showHeader":true}
- chart: {"chartType":"bar|line|pie|doughnut","datasourceId":"__ds__","xField":"k","yField":"k","label":"str"}
- page-number: {"prefix":"Página ","suffix":""}
- qr: {"value":"{{id}}"} | signature: {"signerName":"str","signerRole":"str"}

Rules: no overlaps; report title in header; page-number in footer; professional color in theme.primaryColor.

Output schema (JSON only, no markdown):
{"schemaVersion":1,"pages":[{"id":"page_1","size":"A4","orientation":"portrait","margins":{"top":40,"right":40,"bottom":40,"left":40},"elements":[]}],"selectedPageId":"page_1","selectedElementIds":[],"theme":{"primaryColor":"#HEX","fontFamily":"Inter"},"header":{"enabled":true,"height":50,"elements":[]},"footer":{"enabled":true,"height":30,"elements":[]}}
`.trim();

export interface LayoutGenerateInput {
  name: string;
  description?: string;
  rowMode: 'single' | 'multiple';
  columns: Array<{ key: string; label: string; type: string }>;
  language?: string;
}

export function userPrompt(input: LayoutGenerateInput): string {
  return `Name:${input.name}${input.description ? `\nDesc:${input.description}` : ''}
Mode:${input.rowMode}
Cols:${JSON.stringify(input.columns)}
Lang:${input.language ?? 'es'}`;
}

// Zod schemas matching ga10/shared Report Types
const elementStyleSchema = z.object({
  fontSize: z.number().optional(),
  fontWeight: z.enum(['normal', 'bold']).optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  color: z.string().optional(),
  backgroundColor: z.string().optional(),
  textAlign: z.enum(['left', 'center', 'right', 'justify']).optional(),
});

const canvasElementSchema = z.object({
  id: z.string(),
  type: z.enum(['text', 'table', 'chart', 'qr', 'signature', 'page-number', 'image', 'shape', 'barcode', 'subreport', 'conditional']),
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  locked: z.boolean(),
  visible: z.boolean(),
  conditionalExpr: z.string().optional(),
  binding: z.string().optional(),
  formula: z.string().optional(),
  style: elementStyleSchema.optional(),
  props: z.record(z.unknown()),
});

export const outputSchema = z.object({
  schemaVersion: z.literal(1),
  pages: z.array(
    z.object({
      id: z.string(),
      size: z.literal('A4'),
      orientation: z.literal('portrait'),
      margins: z.object({
        top: z.number(),
        right: z.number(),
        bottom: z.number(),
        left: z.number(),
      }),
      elements: z.array(canvasElementSchema),
    })
  ),
  selectedPageId: z.string().nullable(),
  selectedElementIds: z.array(z.string()),
  theme: z.object({
    primaryColor: z.string(),
    fontFamily: z.string(),
    logoUrl: z.string().optional(),
  }).optional(),
  header: z.object({
    enabled: z.boolean(),
    height: z.number(),
    elements: z.array(canvasElementSchema),
  }).optional(),
  footer: z.object({
    enabled: z.boolean(),
    height: z.number(),
    elements: z.array(canvasElementSchema),
  }).optional(),
});

export type LayoutGenerateOutput = z.infer<typeof outputSchema>;

export const meta = {
  surface: 'wizard-layout-generate',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 3000,
  maxOutputTokens: 2500,
} as const;
