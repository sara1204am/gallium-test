'use client';
import React, { useRef } from 'react';
import type { CanvasElement } from '@ga10/shared';

interface ImageElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

export const ImageElement = React.memo(function ImageElement({ element, mode, mockData = {} }: ImageElementProps) {
  const props = element.props as { src?: string; fit?: 'contain' | 'cover' | 'fill' | 'none'; alt?: string };
  const dropRef = useRef<HTMLDivElement>(null);

  let src = props.src ?? '';
  if (element.binding && mockData[element.binding]) {
    src = String(mockData[element.binding]);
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
      // This would normally dispatch UPDATE_ELEMENT; component would need dispatch prop
      // For now, update local state visually
      if (dropRef.current) {
        const img = dropRef.current.querySelector('img');
        if (img) img.src = String(ev.target?.result ?? '');
      }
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
        {mode === 'design' && <span>Arrastrá una imagen o ingresá URL</span>}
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
