'use client';
import React, { useRef, useState, useCallback, useEffect } from 'react';
import { useTranslations, useMessages } from 'next-intl';
import { translateLabel, resolvePath, interpolateTokens, resolveConditionalColors, evalElementFormula, type CanvasElement, type ColorRule } from '@ga10/shared';
import { boundRow } from './binding';

// Highlight {{variable}} tokens with a subtle background
function renderContent(content: string, editing: boolean): React.ReactNode {
  if (editing) return content;
  const parts = content.split(/({{[^}]+}})/g);
  return parts.map((part, i) => {
    if (part.startsWith('{{') && part.endsWith('}}')) {
      return (
        <mark key={i} style={{ background: 'rgba(99,102,241,0.12)', borderRadius: 2, padding: '0 2px', color: 'var(--color-primary, #6366f1)', fontStyle: 'italic' }}>
          {part}
        </mark>
      );
    }
    return part;
  });
}

interface TextElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
  onUpdate?: (patch: Partial<CanvasElement>) => void;
}

export const TextElement = React.memo(function TextElement({ element, mode, mockData = {}, onUpdate }: TextElementProps) {
  const t = useTranslations('reports.designer.elements');
  const messages = useMessages() as Record<string, unknown>;
  const props = element.props as {
    content?: string;
    text?: string;
    placeholder?: string;
  };
  const s = element.style ?? {};
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLDivElement>(null);

  // Accept both `content` (canonical) and `text` (what the AI copilot sometimes
  // writes) so AI-added text shows on the canvas/preview, not just on generation.
  const rawContent = props.content ?? props.text ?? '';

  // Bind against the element's datasource row (keyed by props.datasourceId),
  // mirroring the backend renderer's resolveText so the preview matches the PDF.
  const row = boundRow(element, mockData);

  // All rows of the element's datasource — a formula may aggregate (SUM/AVG/…).
  const dsId = (element.props as { datasourceId?: string }).datasourceId;
  const formulaRows = (dsId && Array.isArray(mockData[dsId]) ? mockData[dsId] : []) as Record<string, unknown>[];

  let displayContent = rawContent;
  if (element.formula) {
    // Formula wins over binding/content (matches the server pre-pass, which bakes
    // the formula into props.text and clears the binding). On the design canvas
    // show the expression itself (no data yet); in preview show the computed value.
    if (mode === 'design') {
      displayContent = element.formula;
    } else {
      const r = evalElementFormula(element.formula, formulaRows);
      displayContent = r && r.value != null ? String(r.value) : '';
    }
  } else if (element.binding) {
    const val = resolvePath(element.binding, row);
    if (val != null) {
      displayContent = String(val);
    } else if (mode === 'design') {
      // No data yet (design mode) — show the bound field so the canvas isn't misleading.
      displayContent = `{{${element.binding}}}`;
    } else {
      // Preview/real with no value → empty. A bound element shows DATA, never the
      // leftover literal content (e.g. the default "Texto nuevo").
      displayContent = '';
    }
  } else if (mode === 'preview') {
    // Resolve the authored text as an i18n key (no-op for normal text), then fill
    // any {{data tokens}} from the row — matching the export/email engines.
    displayContent = interpolateTokens(translateLabel(rawContent, messages), row);
  }

  const isEmpty = !displayContent.trim();

  // Conditional color: first matching rule per target overrides the static style.
  // `{{value}}` = the element's bound value (or the shown text when not bound).
  const condValue = (!element.formula && element.binding) ? resolvePath(element.binding, row) : displayContent;
  const cond = resolveConditionalColors(element.props['colorRules'] as ColorRule[] | undefined, condValue, row);

  // Inicializa el contenido editable UNA SOLA VEZ cuando arranca el modo edición.
  // No usar dangerouslySetInnerHTML porque React lo resetea en cada re-render.
  useEffect(() => {
    if (!editing || !editRef.current) return;
    editRef.current.innerText = rawContent;
    editRef.current.focus();
    // Mueve el cursor al final
    const range = document.createRange();
    const sel = window.getSelection();
    range.selectNodeContents(editRef.current);
    range.collapse(false);
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps

  const startEdit = useCallback(() => {
    if (mode !== 'design') return;
    setEditing(true);
  }, [mode]);

  const stopEdit = useCallback(() => {
    if (editRef.current && onUpdate) {
      const newContent = editRef.current.innerText ?? '';
      if (newContent !== rawContent) {
        // Write the canonical `content` and drop any legacy `text` so the value
        // has a single source of truth (the engines read `text ?? content`).
        const { text: _legacyText, ...restProps } = element.props as Record<string, unknown>;
        onUpdate({ props: { ...restProps, content: newContent } });
      }
    }
    setEditing(false);
  }, [onUpdate, element.props, rawContent]);

  return (
    <div
      onDoubleClick={startEdit}
      style={{
        width: '100%', height: '100%',
        fontSize: s.fontSize ?? 12,
        fontWeight: s.fontWeight ?? 'normal',
        fontStyle: s.fontStyle ?? 'normal',
        color: cond.textColor ?? s.color ?? 'inherit',
        textAlign: (s.textAlign as React.CSSProperties['textAlign']) ?? 'left',
        backgroundColor: cond.background ?? s.backgroundColor,
        padding: s.padding ?? 4,
        overflow: 'hidden',
        boxSizing: 'border-box',
        cursor: mode === 'design' ? 'text' : 'default',
        border: editing ? '1px solid var(--color-primary)' : undefined,
        outline: 'none',
      }}
    >
      {editing ? (
        <div
          ref={editRef}
          contentEditable
          suppressContentEditableWarning
          onBlur={stopEdit}
          onKeyDown={(e) => { if (e.key === 'Escape') { setEditing(false); } }}
          style={{ width: '100%', outline: 'none', minHeight: '1em', whiteSpace: 'pre-wrap' }}
        />
      ) : isEmpty ? (
        <span style={{ color: 'var(--color-text-secondary, #9ca3af)', fontStyle: 'italic', fontSize: '0.9em' }}>
          {props.placeholder ?? (element.binding ? `{{${element.binding}}}` : t('textPlaceholder'))}
        </span>
      ) : (
        <span>{renderContent(displayContent, false)}</span>
      )}
    </div>
  );
});
