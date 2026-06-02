'use client';
import React from 'react';
import type { CanvasElement } from '@ga10/shared';
import { TextElement } from './TextElement';
import { TableElement } from './TableElement';
import { ChartElement } from './ChartElement';
import { QrElement } from './QrElement';
import { SignatureElement } from './SignatureElement';
import { PageNumberElement } from './PageNumberElement';
import { ImageElement } from './ImageElement';
import { BarcodeElement } from './BarcodeElement';
import { SubreportElement } from './SubreportElement';
import { ConditionalElement } from './ConditionalElement';

interface ElementRendererProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
  pageIndex?: number;
  totalPages?: number;
  onUpdate?: (patch: Partial<CanvasElement>) => void;
}

export const ElementRenderer = React.memo(function ElementRenderer({
  element,
  mode,
  mockData = {},
  pageIndex = 1,
  totalPages = 1,
  onUpdate,
}: ElementRendererProps) {
  const commonProps = { element, mode, mockData };

  switch (element.type) {
    case 'text':        return <TextElement {...commonProps} onUpdate={onUpdate} />;
    case 'table':       return <TableElement {...commonProps} />;
    case 'chart':       return <ChartElement {...commonProps} />;
    case 'qr':          return <QrElement {...commonProps} />;
    case 'signature':   return <SignatureElement {...commonProps} />;
    case 'page-number': return <PageNumberElement element={element} mode={mode} pageIndex={pageIndex} totalPages={totalPages} />;
    case 'image':       return <ImageElement {...commonProps} onUpdate={onUpdate} />;
    case 'barcode':     return <BarcodeElement {...commonProps} />;
    case 'subreport':   return <SubreportElement {...commonProps} />;
    case 'conditional': return <ConditionalElement element={element} mode={mode} mockData={mockData} pageIndex={pageIndex} totalPages={totalPages} />;
    case 'shape':
      return (
        <div
          style={{
            width: '100%', height: '100%',
            background: element.style?.backgroundColor ?? 'var(--color-border)',
            borderRadius: element.style?.borderRadius,
            border: element.style?.borderWidth
              ? `${element.style.borderWidth}px solid ${element.style.borderColor ?? '#000'}`
              : undefined,
          }}
        />
      );
    default:
      return (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--color-text-secondary)' }}>
          {element.type}
        </div>
      );
  }
});
