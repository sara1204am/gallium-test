'use client';
import type React from 'react';
import { useState, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Tooltip } from 'primereact/tooltip';
import type { CanvasPage } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';

interface PageTabsProps {
  pages: CanvasPage[];
  selectedPageId: string | null;
  dispatch: React.Dispatch<CanvasAction>;
}

export function PageTabs({ pages, selectedPageId, dispatch }: PageTabsProps) {
  const t = useTranslations('reports.designer.canvas');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function startEdit(page: CanvasPage) {
    setEditingId(page.id);
    setEditValue(t('pageN', { n: pages.indexOf(page) + 1 }));
    setTimeout(() => inputRef.current?.select(), 0);
  }

  function commitEdit(_pageId: string) {
    setEditingId(null);
  }

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        padding: '4px 8px',
        background: 'var(--color-surface-secondary, #f3f4f6)',
        borderTop: '1px solid var(--color-border, #e5e7eb)',
        overflowX: 'auto',
        flexShrink: 0,
        height: 36,
      }}
    >
      {pages.map((page, idx) => {
        const isActive = page.id === selectedPageId;
        const name = t('pageN', { n: idx + 1 });
        return (
          <div
            key={page.id}
            onClick={() => dispatch({ type: 'SELECT_PAGE', pageId: page.id })}
            onDoubleClick={() => startEdit(page)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '2px 8px',
              borderRadius: 4,
              cursor: 'pointer',
              background: isActive ? 'var(--color-surface, #fff)' : 'transparent',
              border: isActive ? '1px solid var(--color-border, #e5e7eb)' : '1px solid transparent',
              fontWeight: isActive ? 600 : 400,
              fontSize: 12,
              whiteSpace: 'nowrap',
            }}
          >
            {editingId === page.id ? (
              <InputText
                ref={inputRef}
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onBlur={() => commitEdit(page.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitEdit(page.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
                style={{ fontSize: 12, padding: '1px 4px', width: 80, height: 20 }}
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <span>{name}</span>
            )}
            {isActive && pages.length > 1 && (
              <Button
                icon="pi pi-times"
                rounded
                text
                size="small"
                severity="secondary"
                style={{ width: 16, height: 16, padding: 0 }}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch({ type: 'DELETE_PAGE', pageId: page.id });
                }}
                tooltip={t('deletePage')}
                tooltipOptions={{ position: 'top' }}
              />
            )}
          </div>
        );
      })}

      <Tooltip target=".page-tab-add" content={t('addPage')} position="top" />
      <Button
        icon="pi pi-plus"
        rounded
        text
        size="small"
        severity="secondary"
        className="page-tab-add"
        style={{ width: 24, height: 24, padding: 0, flexShrink: 0 }}
        onClick={() => dispatch({ type: 'ADD_PAGE' })}
      />
    </div>
  );
}
