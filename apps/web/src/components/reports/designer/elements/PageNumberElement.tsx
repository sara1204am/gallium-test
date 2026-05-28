'use client';
import React from 'react';
import type { CanvasElement } from '@ga10/shared';

interface PageNumberElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  pageIndex: number;
  totalPages: number;
}

export const PageNumberElement = React.memo(function PageNumberElement({
  element, pageIndex, totalPages,
}: PageNumberElementProps) {
  const props = element.props as { prefix?: string; suffix?: string; format?: string };
  const prefix = props.prefix ?? 'Pág. ';
  const suffix = props.suffix ?? '';
  const text = `${prefix}${pageIndex} de ${totalPages}${suffix}`;
  const s = element.style ?? {};

  return (
    <div
      style={{
        width: '100%', height: '100%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: s.fontSize ?? 10,
        color: s.color ?? 'var(--color-text-secondary, #6b7280)',
        textAlign: 'center',
      }}
    >
      {text}
    </div>
  );
});
