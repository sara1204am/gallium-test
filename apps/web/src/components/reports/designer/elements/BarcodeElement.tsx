'use client';
import React, { useEffect, useRef } from 'react';
import type { CanvasElement } from '@ga10/shared';
import JsBarcode from 'jsbarcode';

interface BarcodeElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

const FORMAT_MAP: Record<string, string> = {
  CODE128: 'CODE128',
  'EAN-13': 'EAN13',
  'EAN-8':  'EAN8',
  'UPC-A':  'UPC',
  CODE39:   'CODE39',
};

export const BarcodeElement = React.memo(function BarcodeElement({ element, mockData = {} }: BarcodeElementProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  const props = element.props as {
    value?: string;
    format?: string;
    showText?: boolean;
  };

  let value = props.value ?? '123456789012';
  if (element.binding && mockData[element.binding]) {
    value = String(mockData[element.binding]);
  }
  value = value.replace(/{{(\w+)}}/g, (_, key: string) => String(mockData[key] ?? key));

  const format = FORMAT_MAP[props.format ?? 'CODE128'] ?? 'CODE128';

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    try {
      JsBarcode(svg, value, {
        format,
        displayValue: props.showText !== false,
        fontSize: 10,
        margin: 4,
      });
    } catch {
      // Invalid value for format — show placeholder
    }
  }, [value, format, props.showText]);

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff' }}>
      <svg ref={svgRef} style={{ maxWidth: '100%', maxHeight: '100%' }} />
    </div>
  );
});
