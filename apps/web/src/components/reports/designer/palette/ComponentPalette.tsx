'use client';
import React, { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import type { CanvasAction } from '@/hooks/useReportCanvas';
import { ELEMENT_TYPES, type ElementTypeConfig } from '../elementConfig';

// Maps a palette entry's id (or type) to translation key suffixes for label/description.
const ELEMENT_LABEL_KEY: Record<string, string> = {
  text: 'elementText',
  table: 'elementTable',
  chart: 'elementChart',
  image: 'elementImage',
  qr: 'elementQr',
  barcode: 'elementBarcode',
  signature: 'elementSignature',
  'docuseal-signature': 'elementDocusealSignature',
  'page-number': 'elementPageNumber',
  subreport: 'elementSubreport',
  shape: 'elementShape',
};

export const DRAG_DATA_KEY = 'application/report-element';

interface Props {
  pageId: string;
  dispatch: React.Dispatch<CanvasAction>;
  /** True when a DocuSeal signature field is already placed — its palette entry
   *  is then disabled (only one per template). */
  signaturePlaced?: boolean;
  /** Called when the user tries to add a second signature field (for a toast). */
  onBlockedAdd?: () => void;
}

// ── Mini SVG previews ─────────────────────────────────────────────────────────

function ElementPreview({ type }: { type: string }) {
  const S: React.CSSProperties = { width: '100%', height: '100%' };
  switch (type) {
    case 'text':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 36" style={S}>
          <rect x="4" y="7" width="56" height="5" rx="2.5" fill="currentColor" opacity=".65" />
          <rect x="4" y="16" width="48" height="3.5" rx="1.75" fill="currentColor" opacity=".35" />
          <rect x="4" y="23" width="36" height="3.5" rx="1.75" fill="currentColor" opacity=".22" />
        </svg>
      );
    case 'table':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 40" style={S}>
          <rect x="3" y="3" width="58" height="9" rx="1.5" fill="currentColor" opacity=".5" />
          {([14, 22, 30] as number[]).map((y) => (
            <React.Fragment key={y}>
              <rect x="3" y={y} width="17" height="5" rx="1" fill="currentColor" opacity=".18" />
              <rect x="24" y={y} width="17" height="5" rx="1" fill="currentColor" opacity=".18" />
              <rect x="44" y={y} width="17" height="5" rx="1" fill="currentColor" opacity=".18" />
            </React.Fragment>
          ))}
        </svg>
      );
    case 'chart':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 40" style={S}>
          <rect x="5" y="27" width="9" height="9" rx="1" fill="currentColor" opacity=".4" />
          <rect x="18" y="18" width="9" height="18" rx="1" fill="currentColor" opacity=".6" />
          <rect x="31" y="10" width="9" height="26" rx="1" fill="currentColor" opacity=".8" />
          <rect x="44" y="20" width="9" height="16" rx="1" fill="currentColor" opacity=".55" />
          <line x1="3" y1="36" x2="62" y2="36" stroke="currentColor" strokeWidth="1" opacity=".3" />
        </svg>
      );
    case 'image':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 40" style={S}>
          <rect x="3" y="3" width="58" height="34" rx="3" fill="currentColor" stroke="currentColor" strokeWidth="1" opacity=".3" />
          <circle cx="18" cy="14" r="5" fill="currentColor" opacity=".3" />
          <path d="M 3 30 L 22 16 L 34 24 L 46 14 L 61 28 L 61 37 L 3 37 Z" fill="currentColor" opacity=".28" />
        </svg>
      );
    case 'qr':
      return (
        <svg aria-hidden="true" viewBox="0 0 40 40" style={S}>
          <rect x="3" y="3" width="14" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" opacity=".6" />
          <rect x="6" y="6" width="8" height="8" rx=".5" fill="currentColor" opacity=".6" />
          <rect x="23" y="3" width="14" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" opacity=".6" />
          <rect x="26" y="6" width="8" height="8" rx=".5" fill="currentColor" opacity=".6" />
          <rect x="3" y="23" width="14" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" opacity=".6" />
          <rect x="6" y="26" width="8" height="8" rx=".5" fill="currentColor" opacity=".6" />
          <rect x="23" y="23" width="5" height="5" fill="currentColor" opacity=".45" />
          <rect x="32" y="23" width="5" height="5" fill="currentColor" opacity=".45" />
          <rect x="23" y="32" width="5" height="5" fill="currentColor" opacity=".45" />
          <rect x="27.5" y="27.5" width="5" height="5" fill="currentColor" opacity=".45" />
          <rect x="32" y="32" width="5" height="5" fill="currentColor" opacity=".45" />
        </svg>
      );
    case 'signature':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 36" style={S}>
          <path d="M 4 26 Q 14 10 22 22 Q 30 34 40 12 Q 48 2 60 16" fill="none" stroke="currentColor" strokeWidth="2.5" opacity=".65" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="4" y1="31" x2="60" y2="31" stroke="currentColor" strokeWidth="1" opacity=".3" strokeDasharray="3 2" />
        </svg>
      );
    case 'barcode':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 36" style={S}>
          {([4, 8, 11, 15, 19, 22, 26, 29, 33, 37, 40, 44, 48, 51, 55, 59] as number[]).map((x, i) => (
            <rect key={x} x={x} y="4" width={i % 3 === 0 ? 2.5 : 1.5} height="24" fill="currentColor" opacity=".7" />
          ))}
        </svg>
      );
    case 'page-number':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 36" style={S}>
          <rect x="20" y="5" width="24" height="26" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" opacity=".4" />
          <text x="32" y="24" textAnchor="middle" fontSize="14" fontWeight="bold" fill="currentColor" opacity=".65">#</text>
        </svg>
      );
    case 'subreport':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 40" style={S}>
          <rect x="3" y="3" width="36" height="30" rx="2" fill="currentColor" stroke="currentColor" strokeWidth="1.5" opacity=".35" />
          <rect x="16" y="13" width="36" height="22" rx="2" fill="currentColor" stroke="currentColor" strokeWidth="1.5" opacity=".5" />
          <rect x="20" y="17" width="18" height="3" rx="1.5" fill="currentColor" opacity=".5" />
          <rect x="20" y="23" width="12" height="2.5" rx="1.25" fill="currentColor" opacity=".35" />
        </svg>
      );
    case 'shape':
      return (
        <svg aria-hidden="true" viewBox="0 0 64 40" style={S}>
          <rect x="6" y="9" width="30" height="22" rx="2" fill="none" stroke="currentColor" strokeWidth="2" opacity=".6" />
          <ellipse cx="48" cy="20" rx="11" ry="9" fill="currentColor" opacity=".3" />
        </svg>
      );
    default:
      return <i className="pi pi-question-circle" style={{ fontSize: 22, opacity: 0.45 }} />;
  }
}

// ── Palette Item ──────────────────────────────────────────────────────────────

function PaletteItem({
  et,
  label,
  description,
  expanded,
  disabled = false,
  onDragStart,
  onClick,
}: {
  et: ElementTypeConfig;
  label: string;
  description: string;
  expanded: boolean;
  disabled?: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onClick: () => void;
}) {
  const [hovered, setHovered] = useState(false);

  if (expanded) {
    return (
      <div
        draggable={!disabled}
        onDragStart={disabled ? (e) => e.preventDefault() : onDragStart}
        onClick={onClick}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '7px 6px',
          marginBottom: 2,
          borderRadius: 6,
          cursor: disabled ? 'not-allowed' : 'grab',
          opacity: disabled ? 0.45 : 1,
          userSelect: 'none',
          border: `1px solid ${hovered && !disabled ? 'var(--color-border)' : 'transparent'}`,
          background: hovered && !disabled ? 'var(--color-surface-secondary, #f3f4f6)' : 'transparent',
          transition: 'background 0.1s, border-color 0.1s',
        }}
      >
        {/* Mini preview */}
        <div style={{
          width: 56,
          height: 40,
          flexShrink: 0,
          borderRadius: 5,
          border: '1px solid var(--color-border)',
          background: 'var(--color-bg, #fff)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          color: 'var(--color-primary, #3b82f6)',
          padding: 3,
          boxSizing: 'border-box',
        }}>
          <ElementPreview type={et.id ?? et.type} />
        </div>

        {/* Labels */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {label}
          </div>
          <div style={{ fontSize: 10, color: 'var(--color-text-secondary)', lineHeight: 1.35, marginTop: 2 }}>
            {description}
          </div>
        </div>
      </div>
    );
  }

  // Compact: icon only + native title tooltip
  return (
    <div
      draggable={!disabled}
      onDragStart={disabled ? (e) => e.preventDefault() : onDragStart}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      title={label}
      style={{
        width: 40,
        height: 40,
        margin: '2px auto',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 6,
        cursor: disabled ? 'not-allowed' : 'grab',
        opacity: disabled ? 0.45 : 1,
        userSelect: 'none',
        border: `1px solid ${hovered && !disabled ? 'var(--color-border)' : 'transparent'}`,
        background: hovered && !disabled ? 'var(--color-surface-secondary, #f3f4f6)' : 'transparent',
        transition: 'background 0.1s, border-color 0.1s',
        color: hovered && !disabled ? 'var(--color-primary, #3b82f6)' : 'var(--color-text-secondary)',
      }}
    >
      <i className={et.icon} style={{ fontSize: 16, transition: 'color 0.1s' }} />
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export function ComponentPalette({ pageId, dispatch, signaturePlaced = false, onBlockedAdd }: Props) {
  const t = useTranslations('reports.designer.palette');

  function isDisabled(et: ElementTypeConfig): boolean {
    return et.type === 'docuseal-signature' && signaturePlaced;
  }
  // Start expanded=true so SSR and initial client render match, then sync from localStorage.
  const [expanded, setExpanded] = useState(true);
  useEffect(() => {
    try { if (localStorage.getItem('rpt-palette-expanded') === 'false') setExpanded(false); }
    catch { /* ignore */ }
  }, []);

  function toggleExpanded() {
    const next = !expanded;
    setExpanded(next);
    try { localStorage.setItem('rpt-palette-expanded', String(next)); } catch { /* ignore */ }
  }

  function handleClick(et: ElementTypeConfig) {
    if (!pageId) return;
    if (isDisabled(et)) { onBlockedAdd?.(); return; }
    dispatch({
      type: 'ADD_ELEMENT',
      pageId,
      element: {
        id: crypto.randomUUID(),
        type: et.type,
        x: 72, y: 8,
        w: et.w, h: et.h,
        locked: false, visible: true,
        props: et.defaultProps,
        ...(et.defaultStyle ? { style: et.defaultStyle } : {}),
      },
    });
  }

  function handleDragStart(e: React.DragEvent, et: ElementTypeConfig) {
    e.dataTransfer.setData(
      DRAG_DATA_KEY,
      JSON.stringify({ type: et.type, defaultProps: et.defaultProps, defaultStyle: et.defaultStyle, w: et.w, h: et.h }),
    );
    e.dataTransfer.effectAllowed = 'copy';
  }

  return (
    <div
      style={{
        width: expanded ? 220 : 52,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--color-surface, #fff)',
        borderRight: '1px solid var(--color-border)',
        transition: 'width 0.18s ease',
        overflow: 'hidden',
        zIndex: 10,
      }}
    >
      {/* Header row */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: expanded ? 'space-between' : 'center',
        padding: expanded ? '7px 10px 7px 10px' : '7px 0',
        borderBottom: '1px solid var(--color-border)',
        flexShrink: 0,
        minHeight: 34,
      }}>
        {expanded && (
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.7, color: 'var(--color-text-secondary)', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
            {t('title')}
          </span>
        )}
        <button
          type="button"
          onClick={toggleExpanded}
          title={expanded ? t('collapse') : t('expand')}
          style={{
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            padding: 4,
            borderRadius: 4,
            color: 'var(--color-text-secondary)',
            display: 'flex',
            alignItems: 'center',
            lineHeight: 1,
          }}
        >
          <i className={`pi pi-chevron-${expanded ? 'left' : 'right'}`} style={{ fontSize: 10 }} />
        </button>
      </div>

      {/* Item list */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: expanded ? '6px 6px' : '6px 0',
      }}>
        {ELEMENT_TYPES.map((et) => {
          const keyBase = ELEMENT_LABEL_KEY[et.id ?? et.type];
          return (
            <PaletteItem
              key={et.id ?? et.type}
              et={et}
              label={keyBase ? t(`${keyBase}Label`) : et.label}
              description={keyBase ? t(`${keyBase}Desc`) : et.description}
              expanded={expanded}
              disabled={isDisabled(et)}
              onDragStart={(e) => handleDragStart(e, et)}
              onClick={() => handleClick(et)}
            />
          );
        })}
      </div>

      {/* Footer hint */}
      {expanded && (
        <div style={{
          padding: '6px 10px',
          borderTop: '1px solid var(--color-border)',
          fontSize: 9.5,
          color: 'var(--color-text-secondary)',
          lineHeight: 1.4,
          flexShrink: 0,
        }}>
          <i className="pi pi-info-circle" style={{ marginRight: 4, opacity: 0.6 }} />
          {t('dragHint')}
        </div>
      )}
    </div>
  );
}
