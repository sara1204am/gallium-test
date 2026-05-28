'use client';
import React, { useEffect, useRef } from 'react';
import type { CanvasElement } from '@ga10/shared';
import QRCode from 'qrcode';

interface QrElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

export const QrElement = React.memo(function QrElement({ element, mockData = {} }: QrElementProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const props = element.props as {
    value?: string;
    errorCorrection?: 'L' | 'M' | 'Q' | 'H';
    margin?: number;
  };

  let value = props.value ?? '';
  
  if (element.binding) {
    if (mockData[element.binding] !== undefined) {
      value = String(mockData[element.binding]);
    } else {
      // Si hay binding pero no hay datos (ej. modo Diseño), mostramos un texto representativo
      value = `[Binding: ${element.binding}]`;
    }
  } else if (element.formula) {
    // Las fórmulas se calculan en el backend. En el diseñador, usamos esto como placeholder:
    value = `[Fórmula: ${element.formula}]`;
  } else {
    // Si no hay binding ni fórmula, resolvemos los tokens {{...}} del valor estático
    if (value) {
      value = value.replace(/{{(\w+)}}/g, (_, key: string) => String(mockData[key] ?? `{{${key}}}`));
    }
  }

  // Fallback final de seguridad porque la librería QRCode crashea si el texto es vacío
  if (!value.trim()) {
    value = '[QR sin configurar]';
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
