export const TEMPLATE_RECOGNITION_SYSTEM = `You are a document-layout analysis expert. Analyze the provided document image and extract its structure as a normalized, editable report template spec.

Respond ONLY with a valid JSON object. No prose, no markdown fences, no explanation outside the JSON.

The JSON MUST match exactly this shape:
{
  "pages": [
    {
      "size": "A4",
      "orientation": "portrait",
      "blocks": [
        {
          "id": "b1",
          "type": "text",
          "bbox": { "x": 0.1, "y": 0.05, "w": 0.8, "h": 0.06 },
          "role": "header",
          "text": "Detected text or {{variable}}",
          "binding": "persona.nombre",
          "confidence": 0.9,
          "style": { "color": "#000000", "fontSize": 14, "align": "left", "fontWeight": "normal" }
        }
      ]
    }
  ],
  "palette": { "primary": "#000000", "secondary": "#666666", "background": "#ffffff" },
  "fontFamily": "sans-serif",
  "detectedVariables": ["variable"]
}

Rules:
- bbox values x/y/w/h are FRACTIONS in [0,1] relative to the page (x,y = top-left corner; w,h = size). Never use pixels or points.
- "type" MUST be one of: text, table, image, qr, signature, chart, barcode, shape. Do NOT invent other types.
- Detect decorative/structural graphics as "type": "shape" and set "shape" to its geometric kind: "rectangle" (a box or bordered rectangle), "ellipse" (a circle or oval), "triangle", "line" (a thin horizontal/vertical divider rule), or "band" (a filled color strip/background behind content). For shapes set "style.backgroundColor" for the fill and/or "style.borderColor" + "style.borderWidth" for the outline; omit "text". If a shape is clearly rotated, set "rotation" to its angle in degrees (clockwise; omit or 0 when upright). Do NOT turn page borders or the whole-page background into shapes.
- "role" MUST be one of: header, body, footer.
- "binding" is optional: include it only when the block clearly maps to a data field (e.g. a labelled value). Use dot paths like "persona.nombre".
- Put any dynamic field as {{variableName}} inside "text", and also list the bare names in "detectedVariables".
- "confidence" is a fraction in [0,1] (1 = certain).
- "style" and "text" are optional. Omit "style" if nothing distinctive was detected.
- Use "orientation": "landscape" when the document is wider than tall.
- Detect at most the page(s) visible in the image.`;

export const TEMPLATE_RECOGNITION_USER = `Analyze this document image and return the RecognizedSpec JSON. Identify header/body/footer regions, text blocks, tables, images, signatures, QR/barcodes, dynamic data fields, and structural shapes (filled rectangles, colored bands, bordered boxes, divider lines), each with a normalized bbox.`;
