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
    case 'shape': {
      // Variant carried in props.shape: rectangle (box) | band | line | ellipse.
      // AI-recognized shapes have no props.shape and just a fill → render as a
      // filled box (a thin one reads as a divider), so this is backward-compatible.
      const shape = String((element.props as { shape?: unknown }).shape ?? 'rectangle');
      const s = element.style ?? {};
      const fill = s.backgroundColor;
      const bw = s.borderWidth;
      const bc = s.borderColor ?? '#111827';
      if (shape === 'line') {
        return (
          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center' }}>
            <div style={{ width: '100%', height: Math.max(1, bw ?? 2), background: fill ?? bc, borderRadius: 1 }} />
          </div>
        );
      }
      if (shape === 'triangle') {
        return (
          <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ display: 'block' }}>
            <polygon
              points="50,1 99,99 1,99"
              fill={fill ?? 'transparent'}
              stroke={bw ? bc : 'none'}
              strokeWidth={bw ?? 0}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        );
      }
      return (
        <div
          style={{
            width: '100%', height: '100%', boxSizing: 'border-box',
            background: fill ?? 'transparent',
            borderRadius: shape === 'ellipse' ? '50%' : s.borderRadius,
            border: bw ? `${bw}px solid ${bc}` : fill ? undefined : '1px solid var(--color-border)',
          }}
        />
      );
    }
    default:
      return (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--color-text-secondary)' }}>
          {element.type}
        </div>
      );
  }
});
