import type { CanvasElement, CanvasPage, CanvasState } from '@ga10/shared';
import React from 'react';
import {
  Document,
  Image,
  Page,
  StyleSheet,
  // Alias to avoid collision with React's SVG <text> element type
  Text as PDFText,
  View,
  renderToBuffer,
} from '@react-pdf/renderer';
import QRCode from 'qrcode';

// Derive style type from View's own props to avoid depending on @react-pdf/stylesheet directly
type PDFStyle = React.ComponentPropsWithoutRef<typeof View>['style'];

export class UnsupportedElementError extends Error {
  constructor(public readonly elementType: string) {
    super(`Element type '${elementType}' is not supported in the frontend PDF engine`);
    this.name = 'UnsupportedElementError';
  }
}

const baseStyles = StyleSheet.create({
  pageContent: { flex: 1, position: 'relative' },
});

// @react-pdf uses uppercase for Letter and Legal; A-sizes are fine as-is
const PAGE_SIZE_MAP: Record<string, string> = {
  A3: 'A3',
  A4: 'A4',
  A5: 'A5',
  Letter: 'LETTER',
  Legal: 'LEGAL',
};

function toReactPdfPageSize(size: string): string {
  return PAGE_SIZE_MAP[size] ?? 'A4';
}

function resolveText(el: CanvasElement, data: Record<string, unknown[]>): string {
  if (el.binding) {
    const dsId = el.props['datasourceId'] as string | undefined;
    const firstRow = dsId ? (data[dsId]?.[0] as Record<string, unknown> | undefined) : undefined;
    const source = firstRow ?? {};
    const val = el.binding
      .split('.')
      .reduce<unknown>(
        (obj, key) =>
          obj != null && typeof obj === 'object'
            ? (obj as Record<string, unknown>)[key]
            : undefined,
        source,
      );
    if (val != null) return String(val);
  }
  return String(el.props['text'] ?? el.props['content'] ?? '');
}

function elementStyle(el: CanvasElement): PDFStyle {
  const s = el.style ?? {};
  return {
    position: 'absolute',
    left: el.x,
    top: el.y,
    width: el.w,
    height: el.h,
    fontSize: s.fontSize ?? 12,
    fontWeight: s.fontWeight === 'bold' ? 'bold' : 'normal',
    fontStyle: s.fontStyle === 'italic' ? 'italic' : 'normal',
    color: s.color ?? '#000000',
    backgroundColor: s.backgroundColor,
    textAlign: s.textAlign as 'left' | 'right' | 'center' | 'justify' | undefined,
    borderWidth: s.borderWidth,
    borderColor: s.borderColor,
    borderRadius: s.borderRadius,
    padding: s.padding,
  } as PDFStyle;
}

async function renderElement(
  el: CanvasElement,
  data: Record<string, unknown[]>,
): Promise<React.ReactElement | null> {
  if (!el.visible) return null;

  const s = elementStyle(el);

  switch (el.type) {
    case 'text': {
      return React.createElement(
        PDFText,
        { key: el.id, style: s },
        resolveText(el, data),
      );
    }

    case 'table': {
      const dsId = el.props['datasourceId'] as string | undefined;
      const rows = (dsId ? data[dsId] : undefined) as Record<string, unknown>[] | undefined
        ?? (el.props['rows'] as Record<string, unknown>[] | undefined)
        ?? [];
      const columns = (el.props['columns'] as string[] | undefined) ?? [];
      const colWidth = columns.length > 0 ? el.w / columns.length : el.w;
      return React.createElement(
        View,
        { key: el.id, style: { ...s, flexDirection: 'column' } as PDFStyle },
        ...rows.map((row, ri) =>
          React.createElement(
            View,
            { key: ri, style: { flexDirection: 'row', width: el.w } as PDFStyle },
            ...columns.map((col, ci) =>
              React.createElement(
                View,
                { key: ci, style: { width: colWidth, borderWidth: 0.5, borderColor: '#cccccc', padding: 2 } as PDFStyle },
                React.createElement(
                  PDFText,
                  { style: { fontSize: el.style?.fontSize ?? 10 } as PDFStyle },
                  String(row[col] ?? ''),
                ),
              ),
            ),
          ),
        ),
      );
    }

    case 'image': {
      const url = String(el.props['url'] ?? el.props['src'] ?? '');
      if (!url) return null;
      return React.createElement(Image, { key: el.id, src: url, style: s });
    }

    case 'page-number': {
      return React.createElement(PDFText, {
        key: el.id,
        style: s,
        render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) =>
          `${pageNumber} / ${totalPages}`,
      });
    }

    case 'signature': {
      return React.createElement(
        View,
        { key: el.id, style: { ...s, borderWidth: 1, borderColor: '#000000' } as PDFStyle },
        React.createElement(
          PDFText,
          { style: { fontSize: 8, color: '#666666', position: 'absolute', bottom: 2, left: 2 } as PDFStyle },
          'Firma digital',
        ),
      );
    }

    case 'shape': {
      return React.createElement(View, { key: el.id, style: s });
    }

    case 'qr': {
      const qrValue = String(el.props['value'] ?? el.props['url'] ?? '');
      if (!qrValue) return null;
      const dataUrl = await QRCode.toDataURL(qrValue, { width: el.w, margin: 1 });
      return React.createElement(Image, { key: el.id, src: dataUrl, style: s });
    }

    case 'conditional': {
      const children = (el.props['children'] as CanvasElement[] | undefined) ?? [];
      const rendered = await Promise.all(children.map((c) => renderElement(c, data)));
      const valid = rendered.filter((c): c is React.ReactElement => c !== null);
      return React.createElement(View, { key: el.id, style: s }, ...valid);
    }

    // chart requires html2canvas which is browser-only; use backend engine for reports with charts
    case 'chart':
      throw new UnsupportedElementError('chart');

    case 'barcode':
      throw new UnsupportedElementError('barcode');

    // subreport requires recursive Puppeteer rendering; backend engine only
    case 'subreport':
      throw new UnsupportedElementError('subreport');

    default: {
      const _exhaustive: never = el.type;
      throw new UnsupportedElementError(_exhaustive);
    }
  }
}

async function renderPage(
  page: CanvasPage,
  data: Record<string, unknown[]>,
  index: number,
): Promise<React.ReactElement> {
  const rendered = await Promise.all(page.elements.map((el) => renderElement(el, data)));
  const children = rendered.filter((c): c is React.ReactElement => c !== null);

  return React.createElement(
    Page,
    {
      key: index,
      size: toReactPdfPageSize(page.size) as 'A4',
      orientation: page.orientation,
      style: { padding: 0 } as PDFStyle,
    },
    React.createElement(View, { style: baseStyles.pageContent }, ...children),
  );
}

export async function generatePdfBuffer(
  canvas: CanvasState,
  resolvedData: Record<string, unknown[]> = {},
): Promise<Buffer> {
  const pages = await Promise.all(
    canvas.pages.map((page, i) => renderPage(page, resolvedData, i)),
  );

  const doc = React.createElement(Document, null, ...pages);
  return renderToBuffer(doc);
}
