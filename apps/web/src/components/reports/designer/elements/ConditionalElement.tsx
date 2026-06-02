'use client';
import React, { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CanvasElement } from '@ga10/shared';
import { ElementRenderer } from './ElementRenderer';

interface ConditionalElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
  pageIndex?: number;
  totalPages?: number;
}

function evaluateCondition(expr: string, data: Record<string, unknown>): boolean {
  try {
    // Simple safe evaluation: field op value
    const m = expr.match(/^{{?(\w+)}}?\s*(===?|!==?|>=?|<=?|contains)\s*(.+)$/);
    if (!m) return true;
    const [, field, op, rawVal] = m;
    const fieldVal = data[field!];
    const val = rawVal!.trim().replace(/^["'](.*)["']$/, '$1');
    switch (op) {
      case '=': case '==': case '===': return String(fieldVal) === val;
      case '!=': case '!==': return String(fieldVal) !== val;
      case '>': return Number(fieldVal) > Number(val);
      case '<': return Number(fieldVal) < Number(val);
      case '>=': return Number(fieldVal) >= Number(val);
      case '<=': return Number(fieldVal) <= Number(val);
      case 'contains': return String(fieldVal).includes(val);
      default: return true;
    }
  } catch { return true; }
}

export const ConditionalElement = React.memo(function ConditionalElement({
  element, mode, mockData = {}, pageIndex = 1, totalPages = 1,
}: ConditionalElementProps) {
  const t = useTranslations('reports.designer.elements');
  const props = element.props as {
    condition?: string;
    children?: CanvasElement[];
    isGroup?: boolean;
  };

  const [showTrue, setShowTrue] = useState(true);

  if (props.isGroup) {
    // Group container — just render children at their relative positions
    return (
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        {(props.children ?? []).map((child) => (
          <div
            key={child.id}
            style={{
              position: 'absolute',
              left: child.x * 1.333,
              top: child.y * 1.333,
              width: child.w * 1.333,
              height: child.h * 1.333,
            }}
          >
            <ElementRenderer element={child} mode={mode} mockData={mockData} pageIndex={pageIndex} totalPages={totalPages} />
          </div>
        ))}
      </div>
    );
  }

  const condition = props.condition ?? '';
  const conditionMet = condition ? evaluateCondition(condition, mockData) : true;
  const displayTrue = mode === 'design' ? showTrue : conditionMet;

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {/* Condition header in design mode */}
      {mode === 'design' && condition && (
        <div
          style={{
            position: 'absolute', top: -20, left: 0, zIndex: 5,
            display: 'flex', alignItems: 'center', gap: 4,
            background: 'var(--color-surface-secondary)',
            border: '1px solid var(--color-border)',
            borderRadius: 4, padding: '1px 6px', fontSize: 10,
            cursor: 'pointer',
          }}
          onClick={() => setShowTrue((v) => !v)}
        >
          <i className="pi pi-sitemap" style={{ fontSize: 10 }} />
          <span style={{ fontFamily: 'monospace' }}>{condition}</span>
          <span style={{ opacity: 0.5 }}>{t('conditionalView', { branch: showTrue ? t('conditionalTrue') : t('conditionalFalse') })}</span>
        </div>
      )}

      {/* Children */}
      <div
        style={{
          width: '100%', height: '100%',
          opacity: !displayTrue && mode === 'design' ? 0.3 : 1,
          position: 'relative',
        }}
      >
        {(props.children ?? []).map((child) => (
          <div
            key={child.id}
            style={{
              position: 'absolute',
              left: child.x * 1.333,
              top: child.y * 1.333,
              width: child.w * 1.333,
              height: child.h * 1.333,
            }}
          >
            <ElementRenderer element={child} mode={mode} mockData={mockData} pageIndex={pageIndex} totalPages={totalPages} />
          </div>
        ))}
        {(props.children ?? []).length === 0 && (
          <div
            style={{
              width: '100%', height: '100%',
              border: '1px dashed var(--color-border)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 10, color: 'var(--color-text-secondary)',
            }}
          >
            <i className="pi pi-sitemap" style={{ marginRight: 4 }} />
            {t('conditionalEmpty')}
          </div>
        )}
      </div>
    </div>
  );
});
