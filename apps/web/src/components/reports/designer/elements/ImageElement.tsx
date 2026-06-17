'use client';
import React, { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { resolvePath, interpolateTokens, type CanvasElement } from '@ga10/shared';
import { boundRow } from './binding';

interface ImageElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
  onUpdate?: (patch: Partial<CanvasElement>) => void;
}

export const ImageElement = React.memo(function ImageElement({ element, mode, mockData = {}, onUpdate }: ImageElementProps) {
  const t = useTranslations('reports.designer.elements');
  const props = element.props as { src?: string; fit?: 'contain' | 'cover' | 'fill' | 'none'; alt?: string };
  const dropRef = useRef<HTMLDivElement>(null);

  // Bind against the element's datasource row (keyed by props.datasourceId),
  // mirroring the backend renderer (binding → field; otherwise interpolate {{tokens}}).
  const row = boundRow(element, mockData);
  let src = props.src ?? '';
  if (element.binding) {
    const val = resolvePath(element.binding, row);
    if (val != null) src = String(val);
  } else if (src.includes('{{')) {
    src = interpolateTokens(src, row);
  }

  const fit = props.fit ?? 'contain';

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    // In design mode, accept dropped files and convert to data URL
    const file = e.dataTransfer.files[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      // Persist the dropped image into canvas state (C-11) so it survives
      // re-render, undo/redo and save — instead of only mutating the DOM <img>.
      const dataUrl = String(ev.target?.result ?? '');
      if (dataUrl) onUpdate?.({ props: { ...element.props, src: dataUrl } });
    };
    reader.readAsDataURL(file);
  };

  if (!src) {
    return (
      <div
        ref={dropRef}
        onDragOver={mode === 'design' ? handleDragOver : undefined}
        onDrop={mode === 'design' ? handleDrop : undefined}
        style={{
          width: '100%', height: '100%',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          background: 'var(--color-surface-secondary, #f9fafb)',
          border: '1px dashed var(--color-border, #e5e7eb)',
          color: 'var(--color-text-secondary, #9ca3af)',
          fontSize: 11,
          gap: 4,
        }}
      >
        <i className="pi pi-image" style={{ fontSize: 24 }} />
        {mode === 'design' && <span>{t('imageDropHint')}</span>}
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={props.alt ?? ''}
        style={{ width: '100%', height: '100%', objectFit: fit }}
      />
    </div>
  );
});
