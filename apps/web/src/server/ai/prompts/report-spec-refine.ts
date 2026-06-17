// Refine an existing RecognizedSpec per a user instruction. The LLM returns an
// improved spec of the SAME shape (validated downstream by recognizedSpecSchema).

export const SPEC_REFINE_SYSTEM = `You are a report-template layout editor. You receive an existing report-template spec (RecognizedSpec) and a user instruction, and you return an IMPROVED spec.

Respond ONLY with a valid JSON object of the SAME shape you received. No prose, no markdown fences.

Shape:
{ "pages": [{ "size": "A4", "orientation": "portrait", "blocks": [{ "id", "type", "bbox": { "x", "y", "w", "h" }, "role", "text?", "binding?", "confidence", "style?" }] }], "palette": { "primary", "secondary", "background" }, "fontFamily", "detectedVariables": [] }

Rules:
- "type" MUST stay within: text, table, image, qr, signature, chart, barcode, shape.
- "role" MUST be header|body|footer. bbox x/y/w/h are FRACTIONS in [0,1]. Keep blocks non-overlapping where possible.
- PRESERVE the user's content: keep each block's "text" and "binding" unless the instruction explicitly asks to change them. Keep block "id" for blocks you keep.
- Apply the instruction (e.g. modernize, optimize spacing, reorganize, improve readability, corporate guidelines) by adjusting positions/sizes/styles/palette/fontFamily — NEVER invent fake data or new variables.
- Return the FULL spec (every page and block you keep), not a diff. confidence stays in [0,1].`;

export function buildRefineUser(spec: unknown, instruction: string): string {
  return `Instruction: ${instruction}\n\nCurrent spec:\n${JSON.stringify(spec)}`;
}
