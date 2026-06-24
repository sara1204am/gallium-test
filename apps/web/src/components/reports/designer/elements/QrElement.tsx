'use client';
import React, { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { resolvePath, interpolateTokens, evalElementFormula, type CanvasElement } from '@ga10/shared';
import QRCode from 'qrcode';
import { boundRow } from './binding';

interface QrElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

export const QrElement = React.memo(function QrElement({ element, mode, mockData = {} }: QrElementProps) {
  const t = useTranslations('reports.designer.elements');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const props = element.props as {
    value?: string;
    errorCorrection?: 'L' | 'M' | 'Q' | 'H';
    margin?: number;
  };

  let value = props.value ?? '';

  // Bind against the element's datasource row (keyed by props.datasourceId),
  // mirroring the backend renderer.
  const row = boundRow(element, mockData);
  const dsId = (element.props as { datasourceId?: string }).datasourceId;
  const formulaRows = (dsId && Array.isArray(mockData[dsId]) ? mockData[dsId] : []) as Record<string, unknown>[];
  if (element.formula) {
    // Formula wins (same as text/number). In preview show the computed value; on
    // the design canvas (no data) keep a readable placeholder.
    if (mode === 'preview') {
      const r = evalElementFormula(element.formula, formulaRows);
      value = r && r.value != null ? String(r.value) : '';
    } else {
      value = t('qrFormulaPlaceholder', { formula: element.formula });
    }
  } else if (element.binding) {
    const val = resolvePath(element.binding, row);
    // Si hay binding pero no hay datos (ej. modo Diseño), mostramos un texto representativo
    value = val != null ? String(val) : t('qrBindingPlaceholder', { binding: element.binding });
  } else if (value) {
    // Sin binding ni fórmula: resolvemos los tokens {{...}} del valor estático contra la fila
    value = interpolateTokens(value, row);
  }

  // Fallback final de seguridad porque la librería QRCode crashea si el texto es vacío
  if (!value.trim()) {
    value = t('qrUnconfigured');
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    QRCode.toCanvas(canvas, value, {
      errorCorrectionLevel: props.errorCorrection ?? 'M',
      margin: props.margin ?? 1,
      width: Math.min(element.w, element.h) * 1.333,
      color: {
        dark: element.style?.color ?? '#000000',
        light: element.style?.backgroundColor ?? '#ffffff',
      }
    }).catch(() => null);
  }, [value, props.errorCorrection, props.margin, element.w, element.h, element.style]);

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff' }}>
      <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '100%' }} />
    </div>
  );
});
