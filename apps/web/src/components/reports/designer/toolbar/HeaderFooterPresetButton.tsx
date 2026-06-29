'use client';
import type React from 'react';
import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { OverlayPanel } from 'primereact/overlaypanel';
import { confirmDialog } from 'primereact/confirmdialog';
import type { CanvasState, CanvasZone } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';
import {
  buildHeaderFooterPreset,
  HEADER_FOOTER_PRESETS,
  type HeaderFooterStyle,
} from '../presets/header-footer-presets';

const DEFAULT_PRIMARY = '#2563eb';

/** A zone is "dirty" (user-customized) when it is enabled, has elements, and is not a clean preset. */
export function isZoneDirty(zone?: CanvasZone): boolean {
  return !!zone && zone.enabled && zone.elements.length > 0 && !zone.presetId;
}

interface OptionsProps {
  activeId: HeaderFooterStyle | null;
  onSelect: (id: HeaderFooterStyle | null) => void;
  primaryColor: string;
}

/** Pure option list — rendered inside the popover. Kept separate so it is trivially testable. */
export function HeaderFooterPresetOptions({ activeId, onSelect, primaryColor }: OptionsProps) {
  const t = useTranslations('reports.designer.headerFooter');
  const row = (key: string, active: boolean, onClick: () => void, swatch: React.ReactNode, label: string, desc: string) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
        padding: 7, borderRadius: 8, cursor: 'pointer', background: active ? 'var(--color-surface-secondary, #f3f6fd)' : 'transparent',
        border: active ? `1.5px solid ${primaryColor}` : '1px solid var(--color-border, #e5e7eb)',
      }}
    >
      <span style={{ width: 60, height: 42, flexShrink: 0, borderRadius: 4, overflow: 'hidden', border: '1px solid var(--color-border,#e5e7eb)', background: '#fff' }}>{swatch}</span>
      <span style={{ flex: 1 }}>
        <span style={{ display: 'block', fontSize: 12, fontWeight: 600 }}>{label}</span>
        <span style={{ display: 'block', fontSize: 10, color: 'var(--color-muted,#9ca3af)' }}>{desc}</span>
      </span>
      {active && <span style={{ fontSize: 10, fontWeight: 700, color: primaryColor }}>{t('active')}</span>}
    </button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, width: 290 }}>
      <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.4px', color: 'var(--color-muted,#6b7280)' }}>
        {t('popoverTitle')}
      </div>
      {HEADER_FOOTER_PRESETS.map((p) =>
        row(
          p.id,
          activeId === p.id,
          () => onSelect(p.id),
          <ThumbSwatch style={p.id} primaryColor={primaryColor} />,
          t(p.labelKey),
          t(p.descKey),
        ),
      )}
      {row('none', activeId === null, () => onSelect(null),
        <span style={{ display: 'block', width: '100%', height: '100%', background: 'repeating-linear-gradient(45deg,#fafafa,#fafafa 5px,#fff 5px,#fff 10px)' }} />,
        t('none'), t('noneDesc'))}
    </div>
  );
}

/** Tiny CSS thumbnail per style using the report primary color. */
function ThumbSwatch({ style, primaryColor }: { style: HeaderFooterStyle; primaryColor: string }) {
  if (style === 'band') {
    return (
      <span style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <span style={{ height: 11, background: primaryColor }} />
        <span style={{ flex: 1 }} />
        <span style={{ height: 3, background: primaryColor, margin: '0 4px 3px' }} />
      </span>
    );
  }
  if (style === 'minimal') {
    return (
      <span style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 5, boxSizing: 'border-box' }}>
        <span style={{ fontSize: 7, fontWeight: 700, color: primaryColor }}>Aa</span>
        <span style={{ height: 2, width: 18, background: primaryColor, marginTop: 2 }} />
        <span style={{ flex: 1 }} />
        <span style={{ borderTop: '1px solid #eee', height: 0 }} />
      </span>
    );
  }
  return (
    <span style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <span style={{ height: 13, display: 'flex', alignItems: 'center', background: 'rgba(0,0,0,0.04)' }}>
        <span style={{ width: 3, height: 9, background: primaryColor, margin: '0 4px' }} />
      </span>
      <span style={{ flex: 1 }} />
    </span>
  );
}

interface ButtonProps {
  canvasState: CanvasState;
  dispatch: React.Dispatch<CanvasAction>;
  templateName: string;
}

export function HeaderFooterPresetButton({ canvasState, dispatch, templateName }: ButtonProps) {
  const t = useTranslations('reports.designer.headerFooter');
  const op = useRef<OverlayPanel>(null);

  const primaryColor = canvasState.theme?.primaryColor ?? DEFAULT_PRIMARY;
  const activeId = (canvasState.header?.presetId as HeaderFooterStyle | undefined) ?? null;

  function applyStyle(id: HeaderFooterStyle | null) {
    const run = () => {
      if (id === null) {
        dispatch({ type: 'CLEAR_HEADER_FOOTER' });
        return;
      }
      const { header, footer } = buildHeaderFooterPreset(id, {
        primaryColor,
        title: templateName,
        subtitle: undefined,
        logoUrl: canvasState.theme?.logoUrl,
        pageNumberPrefix: t('pageNumberPrefix'),
      });
      dispatch({ type: 'APPLY_HEADER_FOOTER_PRESET', header, footer });
    };

    const dirty = isZoneDirty(canvasState.header) || isZoneDirty(canvasState.footer);
    op.current?.hide();
    if (dirty) {
      confirmDialog({
        header: t('replaceTitle'),
        message: t('replaceMessage'),
        acceptLabel: t('replaceOk'),
        rejectLabel: t('replaceCancel'),
        accept: run,
      });
    } else {
      run();
    }
  }

  return (
    <>
      <Button
        type="button"
        size="small"
        text
        severity="secondary"
        icon="pi pi-window-maximize"
        style={{ width: 30, height: 30, padding: 0, flexShrink: 0 }}
        aria-label={t('button')}
        tooltip={t('button')}
        tooltipOptions={{ position: 'bottom' }}
        onClick={(e) => op.current?.toggle(e)}
      />
      <OverlayPanel ref={op}>
        <HeaderFooterPresetOptions activeId={activeId} onSelect={applyStyle} primaryColor={primaryColor} />
      </OverlayPanel>
    </>
  );
}
