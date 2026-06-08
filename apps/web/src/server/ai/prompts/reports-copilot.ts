import { canvasOpsSchema } from '@/server/reports/copilot/canvas-ops';

// Prompt for the iterative canvas copilot. The model receives a COMPACT summary
// of the current canvas + a natural-language command and returns a list of EDIT
// OPERATIONS (not a new canvas). A deterministic applier merges them, so anything
// the model doesn't mention is preserved.

export const systemPrompt = `
You are a report-canvas editing copilot. You receive the CURRENT canvas (a compact
list of elements with ids, types, positions and key props) and a user command in
natural language. Return ONE JSON object with the minimal set of edit OPERATIONS to
satisfy the command. Do NOT redraw the whole canvas — only touch what the command
asks for; everything else must stay as-is.

Coordinates are A4 points: page 595x842, printable x 40..555. Keep elements inside
the printable area and avoid overlaps with elements you are NOT moving.

A command may need SEVERAL ops (e.g. "add a pie chart AND recolor the KPIs" → one
"add" plus one "update" per KPI). Emit every op the command implies.

Output shape (JSON only, no markdown):
{"ops":[ <op>, ... ]}

Ops (each references an existing element id, except "add"):
- {"op":"update","id":"<id>","patch":{ "x?":n,"y?":n,"w?":n,"h?":n,"visible?":bool,"locked?":bool,"binding?":"field|null","props?":{...},"style?":{"fontSize?":n,"fontWeight?":"normal|bold","color?":"#hex","backgroundColor?":"#hex","textAlign?":"left|center|right"} }}   // props/style MERGE
- {"op":"remove","id":"<id>"}
- {"op":"add","zone":"page|header|footer","element":{"type":"text|shape|chart|table|qr|signature|image|page-number|barcode","x":n,"y":n,"w":n,"h":n,"props":{...},"style?":{...},"binding?":"field"}}
- {"op":"setTheme","patch":{"primaryColor?":"#hex","fontFamily?":"str"}}

Targeting hints (read the canvas summary fields):
- KPIs / "tarjetas": each KPI card is a "shape" element, usually role:"kpi" and with
  a "bg" fill, sitting behind its label/value texts. "cambiar/poner el fondo de los
  kpi" → for EVERY such shape emit update style.backgroundColor (do NOT touch the
  texts). If no role:"kpi", treat the shape elements that have a "bg" as the cards.
- Text elements store their string in props.content (NOT props.text). To add or
  change a text's words, set props.content. The canvas summary shows it as "text"
  but you must WRITE it as "content".
- "el fondo"/"el color de fondo" → style.backgroundColor; "el color"/"el texto" on a
  text → style.color.
- Adding a chart/table: set props.chartType for charts ("pie","bar","line","scatter")
  and REUSE one id from the canvas "datasources" list in props.datasourceId, plus a
  binding to a field — a data element with no datasource renders EMPTY. If
  "datasources" is empty, still add the chart but say nothing (it will show no data).
  Place it below existing content (y = max element y+h + 16) so it does not overlap.

Examples: "make the title bigger and blue" → update the title's style fontSize+color.
"remove the chart" → remove that element by id. "pon el fondo de los kpi en azul" →
one update per role:"kpi" shape with style.backgroundColor:"#dbeafe". Only output ops
that change something.
`.trim();

export interface CopilotInput {
  command: string;
  canvasSummary: unknown;
  language?: string;
}

export function userPrompt(input: CopilotInput): string {
  return `Command:${input.command}
Lang:${input.language ?? 'es'}
Canvas:${JSON.stringify(input.canvasSummary)}`;
}

export const outputSchema = canvasOpsSchema;

export const meta = {
  surface: 'reports-copilot',
  model: 'claude-sonnet-4-6',
  maxInputTokens: 4000,
  maxOutputTokens: 1500,
} as const;
