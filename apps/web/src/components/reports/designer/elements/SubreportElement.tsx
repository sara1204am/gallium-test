'use client';
import React from 'react';
import { useTranslations } from 'next-intl';
import type { CanvasElement } from '@ga10/shared';

interface SubreportElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

export const SubreportElement = React.memo(function SubreportElement({ element }: SubreportElementProps) {
  const t = useTranslations('reports.designer.elements');
  const props = element.props as { templateId?: string; templateName?: string; renderMode?: string };
  const isBackendOnly = true;

  return (
    <div
      style={{
        width: '100%', height: '100%',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        background: 'var(--color-surface-secondary, #f9fafb)',
        border: '1px dashed var(--color-border, #e5e7eb)',
        gap: 6,
        padding: 8,
        boxSizing: 'border-box',
      }}
    >
      <i className="pi pi-file" style={{ fontSize: 24, color: 'var(--color-text-secondary, #9ca3af)' }} />
      <div style={{ textAlign: 'center', fontSize: 11 }}>
        <div style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>
          {props.templateName ?? t('subreportDefaultName')}
        </div>
        {props.templateId && (
          <div style={{ fontSize: 10, color: 'var(--color-text-secondary)' }}>
            {t('subreportId', { id: props.templateId })}
          </div>
        )}
      </div>
      {isBackendOnly && (
        <span
          style={{
            fontSize: 9, padding: '1px 6px',
            background: 'var(--color-warning-bg, #fef3c7)',
            color: 'var(--color-warning, #92400e)',
            borderRadius: 10,
            border: '1px solid var(--color-warning-border, #fcd34d)',
          }}
        >
          {t('subreportBackendOnly')}
        </span>
      )}
    </div>
  );
});
