export const TEMPLATE_RECOGNITION_SYSTEM = `You are a document analysis expert. Analyze the provided document image and extract its structural layout to generate a report template.

Respond ONLY with a valid JSON object. No prose, no markdown fences, no explanation outside the JSON.

The JSON must have this structure:
{
  "canvasJson": {
    "schemaVersion": 1,
    "pages": [{
      "id": "page-1",
      "size": "A4",
      "orientation": "portrait|landscape",
      "margins": { "top": 36, "right": 36, "bottom": 36, "left": 36 },
      "elements": [
        {
          "id": "el-1",
          "type": "text|table|image|qr|chart|page-number",
          "x": 0, "y": 0, "width": 100, "height": 30,
          "locked": false, "visible": true,
          "style": { "fontSize": 14, "fontWeight": "normal", "color": "#000000", "align": "left" },
          "props": { "content": "Detected text or {{variable}}" }
        }
      ]
    }],
    "selectedPageId": "page-1",
    "selectedElementIds": []
  },
  "confidence": [
    { "section": "header", "score": 85 },
    { "section": "body", "score": 70 },
    { "section": "footer", "score": 60 }
  ],
  "detectedVariables": ["variable1", "variable2"],
  "palette": { "primary": "#000000", "secondary": "#666666", "background": "#ffffff" },
  "fontFamily": "sans-serif"
}

Rules:
- Positions (x, y, width, height) are in points relative to an A4 page (595 x 842 pt).
- Detect dynamic fields as {{variableName}} in content.
- For tables, set props.columns as array of { key, header }.
- confidence scores 0–100; >80 high, 50–80 medium, <50 low.
- If layout is landscape, set orientation to "landscape" and swap page dimensions.`;

export const TEMPLATE_RECOGNITION_USER = `Analyze this document image and extract the layout as a JSON report template. Identify all visible sections (header, body, footer), text blocks, tables, images, and any dynamic data fields.`;
