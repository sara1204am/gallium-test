'use client';
import React from 'react';
import Link from 'next/link';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';
import { OverlayPanel } from 'primereact/overlaypanel';
import { useTranslations } from 'next-intl';
import type { UseReportCanvasReturn } from '@/hooks/useReportCanvas';
import type { PageSize, PageOrientation, Datasource } from '@ga10/shared';
import { HeaderFooterPresetButton } from './HeaderFooterPresetButton';
import { LayoutGalleryButton } from './LayoutGalleryButton';
import { formatTemplateVersion } from '@/components/reports/format-version';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

interface DesignerToolbarProps {
  canvas: UseReportCanvasReturn;
  zoom: number;
  onZoomChange: (z: number) => void;
  onSave: () => void;
  onPreview: () => void;
  isPublished?: boolean;
  /** Published, but the live draft has diverged from the served snapshot. */
  hasUnpublishedChanges?: boolean;
  /** A publish is in flight — disables the publish buttons to block double-clicks. */
  publishing?: boolean;
  onPublish?: () => void;
  onUnpublish?: () => void;
  onOpenData?: () => void;
  saveStatus: 'saved' | 'unsaved' | 'saving';
  templateName: string;
  templateVersion?: string;
  canPublish?: boolean;
  onShowShortcuts: () => void;
  /** Datasources of the template — forwarded to the layout gallery so data
   *  presets build with the real columns. */
  datasources?: Datasource[];
  /** Toggle the side AI assistant drawer. */
  onToggleAssistant?: () => void;
  assistantOpen?: boolean;
  /** Export the current canvas + datasources as a downloadable JSON file. */
  onExportJson?: () => void;
  /** Import a canvas JSON file (validated + confirmed by the workspace). */
  onImportJson?: (file: File) => void;
}

const PAGE_SIZE_OPTIONS: { label: string; value: PageSize }[] = [
  { label: 'A4',     value: 'A4' },
  { label: 'A3',     value: 'A3' },
  { label: 'A5',     value: 'A5' },
  { label: 'Letter', value: 'Letter' },
  { label: 'Legal',  value: 'Legal' },
];

const STATUS_DOT: Record<string, { color: string; labelKey: string }> = {
  saved:   { color: 'var(--color-success, #22c55e)', labelKey: 'statusSaved' },
  unsaved: { color: 'var(--color-warning, #f59e0b)', labelKey: 'statusUnsaved' },
  saving:  { color: 'var(--color-muted, #6b7280)', labelKey: 'statusSaving' },
};

// A visually-grouped cluster of related tools — a subtle "pill" that reads as one
// unit, so the toolbar scans as a few labelled segments instead of one long row
// of buttons. Uses the surface-raised token (dark-mode + theme aware). The
// `aria-label` names the group for screen readers (the icons stay label-less to
// keep the bar compact; tooltips cover discoverability).
function Group({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a toolbar button cluster is an ARIA "group", not a form <fieldset>; the aria-label names it for AT.
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
        flexShrink: 0,
        height: 34,
        padding: '0 3px',
        borderRadius: 8,
        background: 'var(--color-surface-raised, #f3f4f6)',
      }}
    >
      {children}
    </div>
  );
}

// Thin vertical hairline — separates the document-identity cluster from the tools.
function Rule() {
  return (
    <span style={{
      display: 'inline-block',
      width: 1,
      height: 24,
      background: 'var(--color-border, #e5e7eb)',
      flexShrink: 0,
      margin: '0 2px',
      alignSelf: 'center',
    }} />
  );
}

// Icon-only button wrapper with fixed dimensions so it never grows or shrinks
function Btn(props: React.ComponentProps<typeof Button>) {
  const [pressed, setPressed] = React.useState(false);
  const { style: callerStyle, onMouseDown: callerMouseDown, ...rest } = props;
  const callerTransform = (callerStyle as React.CSSProperties | undefined)?.transform ?? '';

  return (
    <Button
      {...rest}
      size="small"
      text
      style={{
        width: 30, height: 30, padding: 0, flexShrink: 0,
        transition: 'transform 0.08s, opacity 0.08s',
        outline: 'none',
        ...callerStyle,
        transform: pressed
          ? `${callerTransform} scale(0.82)`.trim()
          : callerTransform || undefined,
        opacity: pressed ? 0.7 : undefined,
      }}
      tooltipOptions={{ position: 'bottom', ...props.tooltipOptions }}
      onMouseDown={(e) => {
        e.preventDefault(); // elimina focus ring en click de mouse
        setPressed(true);
        callerMouseDown?.(e);
      }}
      onMouseUp={() => setPressed(false)}
      onMouseLeave={() => setPressed(false)}
    />
  );
}

// A compact toolbar dropdown: one trigger button that opens a small menu of
// icon+label options. Picking one runs its action and leaves its icon on the
// trigger (so the last choice is visible) — collapses a row of buttons into one.
interface ToolMenuOption {
  icon: string;
  label: string;
  onSelect: () => void;
}

function ToolMenu({ triggerIcon, tooltip, options, disabled }: { triggerIcon: string; tooltip: string; options: ToolMenuOption[]; disabled?: boolean }) {
  const op = React.useRef<OverlayPanel>(null);
  const [icon, setIcon] = React.useState(triggerIcon);
  return (
    <span style={{ position: 'relative', flexShrink: 0, display: 'inline-flex' }}>
      <Btn icon={icon} severity="secondary" tooltip={tooltip} disabled={disabled} onClick={(e) => op.current?.toggle(e)} />
      <span style={{ position: 'absolute', bottom: 1, right: 2, pointerEvents: 'none', color: 'var(--color-text-secondary)', lineHeight: 1 }}>
        <i className="pi pi-chevron-down" style={{ fontSize: 7 }} />
      </span>
      <OverlayPanel ref={op} pt={{ content: { style: { padding: 6 } } }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 168 }}>
          {options.map((o) => (
            <button
              key={o.label}
              type="button"
              onClick={() => { o.onSelect(); setIcon(o.icon); op.current?.hide(); }}
              style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', textAlign: 'left', padding: '6px 8px', border: 'none', background: 'transparent', borderRadius: 6, cursor: 'pointer', fontSize: 12, color: 'var(--color-text)' }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-surface-secondary, #f3f4f6)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
            >
              <i className={o.icon} style={{ fontSize: 13, width: 16, textAlign: 'center' }} />
              {o.label}
            </button>
          ))}
        </div>
      </OverlayPanel>
    </span>
  );
}

type MarginSide = 'top' | 'right' | 'bottom' | 'left';
const MARGIN_PRESETS: { key: string; v: number }[] = [
  { key: 'marginNormal', v: 36 },
  { key: 'marginNarrow', v: 18 },
  { key: 'marginWide',   v: 72 },
  { key: 'marginNone',   v: 0 },
];

// Page margins editor (pt) — opens a small panel with the four sides + presets.
// Margins are a design guide: the canvas + live preview draw them as a dashed
// safe-area, and the render engines lay tables/zones out within them.
function MarginsControl({
  margins,
  onChange,
  tt,
}: {
  margins: { top: number; right: number; bottom: number; left: number };
  onChange: (patch: Partial<Record<MarginSide, number>>) => void;
  tt: ReturnType<typeof useTranslations>;
}) {
  const op = React.useRef<OverlayPanel>(null);
  const field = (side: MarginSide, labelKey: string) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, color: 'var(--color-text-secondary)' }}>
      {tt(labelKey)}
      <InputNumber
        value={margins[side]}
        onValueChange={(e) => onChange({ [side]: Math.max(0, e.value ?? 0) })}
        min={0} max={300} suffix=" pt"
        inputStyle={{ width: 78, fontSize: 12, padding: '4px 6px', textAlign: 'center' }}
      />
    </label>
  );
  return (
    <span style={{ position: 'relative', flexShrink: 0, display: 'inline-flex' }}>
      <Btn icon="pi pi-clone" severity="secondary" tooltip={tt('margins')} onClick={(e) => op.current?.toggle(e)} />
      <OverlayPanel ref={op} pt={{ content: { style: { padding: 12 } } }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 210 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text)' }}>{tt('marginsTitle')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {field('top', 'marginTop')}
            {field('right', 'marginRight')}
            {field('bottom', 'marginBottom')}
            {field('left', 'marginLeft')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {MARGIN_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => onChange({ top: p.v, right: p.v, bottom: p.v, left: p.v })}
                style={{ fontSize: 11, padding: '3px 9px', border: '1px solid var(--color-border, #e5e7eb)', borderRadius: 99, background: 'var(--color-surface)', cursor: 'pointer', color: 'var(--color-text)' }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-surface-secondary, #f3f4f6)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--color-surface)'; }}
              >
                {tt(p.key)}
              </button>
            ))}
          </div>
        </div>
      </OverlayPanel>
    </span>
  );
}

export function DesignerToolbar({
  canvas,
  zoom,
  onZoomChange,
  onSave,
  onPreview,
  isPublished = false,
  hasUnpublishedChanges = false,
  publishing = false,
  onPublish,
  onUnpublish,
  onOpenData,
  saveStatus,
  templateName,
  templateVersion,
  canPublish,
  onShowShortcuts,
  datasources,
  onToggleAssistant,
  assistantOpen = false,
  onExportJson,
  onImportJson,
}: DesignerToolbarProps) {
  const tt = useTranslations('reports.designer.toolbar');
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const { dispatch, canUndo, canRedo, currentPage, selectedElements, canvasState, activeZone, gridConfig } = canvas;
  const undoCount = (canvas as { past?: unknown[] }).past?.length ?? 0;
  const redoCount = (canvas as { future?: unknown[] }).future?.length ?? 0;

  const hasSelection   = selectedElements.length > 0;
  const hasMulti       = selectedElements.length >= 2;
  const selectedIds    = selectedElements.map((e) => e.id);
  const pageId         = currentPage?.id ?? '';
  // Group / Ungroup state
  const singleSelected    = selectedElements.length === 1 ? selectedElements[0] : undefined;
  const singleIsGroup     = Boolean(singleSelected?.props['isGroup']);
  const groupChildCount   = singleIsGroup
    ? ((singleSelected?.props['children'] as unknown[] | undefined)?.length ?? 0)
    : 0;
  const canGroup          = hasMulti;
  const canUngroup        = singleIsGroup;

  const statusInfo = STATUS_DOT[saveStatus]!;

  // A tiny count badge reused by ungroup / undo / redo.
  const CountBadge = ({ value }: { value: number | string }) => (
    <span style={{
      position: 'absolute', top: 3, right: 3,
      fontSize: 8, background: 'var(--color-primary, #6366f1)', color: '#fff',
      borderRadius: 6, padding: '0 3px', lineHeight: '12px',
      pointerEvents: 'none', zIndex: 1,
    }}>
      {value}
    </span>
  );

  return (
    <div data-onboarding="toolbar" style={{
      height: 48,
      display: 'flex',
      alignItems: 'stretch',
      background: 'var(--color-surface, #fff)',
      borderBottom: '1px solid var(--color-border, #e5e7eb)',
      flexShrink: 0,
    }}>

      {/* ── Scrollable tool groups ───────────────────────────────────────── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        overflowX: 'auto',
        overflowY: 'hidden',
        flex: '1 1 0',
        minWidth: 0,
        padding: '0 8px',
        scrollbarWidth: 'thin',
        scrollbarColor: 'var(--color-border, #d1d5db) transparent',
      }}>

        {/* Document identity: back + name + version + save status (no pill) */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <Link
            href="/reports/templates"
            prefetch
            title={tt('backToTemplates')}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: 28, height: 28, flexShrink: 0,
              border: 'none', borderRadius: 6, cursor: 'pointer', textDecoration: 'none',
              background: 'transparent', color: 'var(--color-text-secondary)',
              transition: 'background 0.13s, color 0.13s',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-surface-secondary, #f3f4f6)'; e.currentTarget.style.color = 'var(--color-text-primary)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--color-text-secondary)'; }}
          >
            <i className="pi pi-arrow-left" style={{ fontSize: 13 }} />
          </Link>

          <span style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', color: 'var(--color-text-primary)', flexShrink: 0, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {templateName}
          </span>
          {templateVersion && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--color-text-secondary)',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                padding: '1px 8px',
                borderRadius: 99,
                background: 'var(--color-surface-secondary, #f3f4f6)',
              }}
            >
              {tt('version')}: {formatTemplateVersion(templateVersion)}
            </span>
          )}
          <span style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
            {saveStatus === 'saving'
              ? <i className="pi pi-spin pi-spinner" style={{ fontSize: 10, color: statusInfo.color }} />
              : <span style={{ width: 8, height: 8, borderRadius: '50%', background: statusInfo.color, display: 'inline-block' }} />}
            <span style={{ fontSize: 11, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>{tt(statusInfo.labelKey)}</span>
          </span>
        </div>

        <Rule />

        {/* ── Editar: delete · group · ungroup ── */}
        <Group label={tt('groupEdit')}>
          <Btn icon="pi pi-trash" severity="danger" tooltip={tt('deleteEl')}
            disabled={!hasSelection}
            onClick={() => { if (!pageId) return; dispatch({ type: 'DELETE_ELEMENT', pageId, elementIds: selectedIds }); }}
          />
          <Btn
            icon="pi pi-objects-column"
            severity="secondary"
            tooltip={tt('group')}
            disabled={!canGroup}
            onClick={() => { if (!pageId) return; dispatch({ type: 'GROUP_ELEMENTS', pageId, elementIds: selectedIds }); }}
          />
          <span style={{ position: 'relative', flexShrink: 0, display: 'inline-flex' }}>
            <Btn
              icon="pi pi-sitemap"
              severity="secondary"
              tooltip={tt('ungroup')}
              disabled={!canUngroup}
              onClick={() => {
                if (!pageId || !singleSelected) return;
                dispatch({ type: 'UNGROUP_ELEMENTS', pageId, groupId: singleSelected.id });
              }}
            />
            {canUngroup && groupChildCount > 0 && <CountBadge value={groupChildCount} />}
          </span>
        </Group>

        {/* ── Organizar: align · distribute · layers ── */}
        <Group label={tt('groupArrange')}>
          <ToolMenu
            triggerIcon="pi pi-align-center"
            tooltip={tt('alignH')}
            disabled={!hasSelection}
            options={[
              { icon: 'pi pi-align-left', label: tt('alignLeft'), onSelect: () => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selectedIds, alignment: 'left' }) },
              { icon: 'pi pi-align-center', label: tt('alignCenterH'), onSelect: () => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selectedIds, alignment: 'center-h' }) },
              { icon: 'pi pi-align-right', label: tt('alignRight'), onSelect: () => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selectedIds, alignment: 'right' }) },
            ]}
          />
          <ToolMenu
            triggerIcon="pi pi-arrows-v"
            tooltip={tt('alignV')}
            disabled={!hasSelection}
            options={[
              { icon: 'pi pi-arrow-up', label: tt('alignTop'), onSelect: () => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selectedIds, alignment: 'top' }) },
              { icon: 'pi pi-minus', label: tt('alignCenterV'), onSelect: () => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selectedIds, alignment: 'center-v' }) },
              { icon: 'pi pi-arrow-down', label: tt('alignBottom'), onSelect: () => dispatch({ type: 'ALIGN_ELEMENTS', pageId, elementIds: selectedIds, alignment: 'bottom' }) },
            ]}
          />
          <ToolMenu
            triggerIcon="pi pi-images"
            tooltip={tt('layers')}
            disabled={!hasSelection}
            options={[
              { icon: 'pi pi-angle-double-up', label: tt('bringToFront'), onSelect: () => dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: selectedIds[0]!, direction: 'bring-to-front' }) },
              { icon: 'pi pi-angle-up', label: tt('bringForward'), onSelect: () => dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: selectedIds[0]!, direction: 'bring-forward' }) },
              { icon: 'pi pi-angle-down', label: tt('sendBackward'), onSelect: () => dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: selectedIds[0]!, direction: 'send-backward' }) },
              { icon: 'pi pi-angle-double-down', label: tt('sendToBack'), onSelect: () => dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: selectedIds[0]!, direction: 'send-to-back' }) },
            ]}
          />
        </Group>

        {/* ── Diseño: grid · header · footer · presets · gallery ── */}
        <Group label={tt('groupLayout')}>
          <Btn
            icon="pi pi-table"
            severity="secondary"
            tooltip={tt('toggleGrid')}
            style={gridConfig.visible ? { color: 'var(--color-primary, #6366f1)' } : undefined}
            onClick={() => dispatch({ type: 'SET_GRID_CONFIG', config: { visible: !gridConfig.visible } })}
          />
          <Btn
            icon="pi pi-window-maximize"
            severity="secondary"
            tooltip={tt('sharedHeader')}
            style={canvasState.header?.enabled ? { color: 'var(--color-primary, #6366f1)' } : undefined}
            onClick={() => dispatch({ type: 'SET_ZONE', zone: 'header', enabled: !canvasState.header?.enabled })}
          />
          <Btn
            icon="pi pi-window-minimize"
            severity="secondary"
            tooltip={tt('sharedFooter')}
            style={canvasState.footer?.enabled ? { color: 'var(--color-success, #10b981)' } : undefined}
            onClick={() => dispatch({ type: 'SET_ZONE', zone: 'footer', enabled: !canvasState.footer?.enabled })}
          />
          <HeaderFooterPresetButton
            canvasState={canvasState}
            dispatch={dispatch}
            templateName={templateName}
          />
          <LayoutGalleryButton
            canvasState={canvasState}
            dispatch={dispatch}
            templateName={templateName}
            datasources={datasources}
          />
        </Group>

        {/* ── Página: size · orientation · margins ── */}
        <Group label={tt('groupPage')}>
          <Dropdown
            value={currentPage?.size ?? 'A4'}
            options={PAGE_SIZE_OPTIONS}
            onChange={(e) => { if (pageId) dispatch({ type: 'SET_PAGE_SIZE', pageId, size: e.value as PageSize }); }}
            style={{ width: 84, flexShrink: 0, fontSize: 12, height: 30 }}
            panelStyle={{ fontSize: 12 }}
            pt={{ input: { style: { padding: '0 8px', fontSize: 12, display: 'flex', alignItems: 'center', height: 28 } } }}
          />
          <Btn
            icon="pi pi-tablet"
            severity="secondary" tooltip={tt('changeOrientation')}
            style={currentPage?.orientation === 'landscape' ? { transform: 'rotate(90deg)' } : undefined}
            onClick={() => {
              if (!pageId || !currentPage) return;
              dispatch({ type: 'SET_ORIENTATION', pageId, orientation: (currentPage.orientation === 'landscape' ? 'portrait' : 'landscape') as PageOrientation });
            }}
          />
          <MarginsControl
            margins={currentPage?.margins ?? { top: 36, right: 36, bottom: 36, left: 36 }}
            onChange={(patch) => { if (pageId) dispatch({ type: 'SET_PAGE_MARGINS', pageId, margins: patch }); }}
            tt={tt}
          />
        </Group>

        {/* ── Zoom: out · level · in · fit ── */}
        <Group label={tt('groupZoom')}>
          <Btn icon="pi pi-search-minus" severity="secondary" tooltip={tt('zoomOut')}
            onClick={() => onZoomChange(Math.max(MIN_ZOOM, zoom - 0.1))}
          />
          <span style={{ display: 'inline-flex', flexShrink: 0, width: 64, alignItems: 'center' }}>
            <InputNumber
              value={Math.round(zoom * 100)}
              onValueChange={(e) => onZoomChange(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (e.value ?? 100) / 100)))}
              suffix="%" min={25} max={400} step={10}
              style={{ width: '100%' }}
              inputStyle={{ textAlign: 'center', fontSize: 12, padding: '2px 0', height: 28, width: '100%', background: 'transparent' }}
            />
          </span>
          <Btn icon="pi pi-search-plus" severity="secondary" tooltip={tt('zoomIn')}
            onClick={() => onZoomChange(Math.min(MAX_ZOOM, zoom + 0.1))}
          />
          <Btn icon="pi pi-expand" severity="secondary" tooltip={tt('fitToPage')}
            onClick={() => onZoomChange(0.85)}
          />
        </Group>

        {/* ── Historial: undo · redo ── */}
        <Group label={tt('groupHistory')}>
          <span style={{ position: 'relative', flexShrink: 0, display: 'inline-flex' }}>
            <Btn icon="pi pi-undo" severity="secondary" tooltip={tt('undo')}
              disabled={!canUndo} onClick={() => dispatch({ type: 'UNDO' })}
            />
            {undoCount > 0 && <CountBadge value={undoCount > 9 ? '9+' : undoCount} />}
          </span>
          <span style={{ position: 'relative', flexShrink: 0, display: 'inline-flex' }}>
            <Btn icon="pi pi-replay" severity="secondary" tooltip={tt('redo')}
              disabled={!canRedo} onClick={() => dispatch({ type: 'REDO' })}
            />
            {redoCount > 0 && <CountBadge value={redoCount > 9 ? '9+' : redoCount} />}
          </span>
        </Group>

      </div>

      {/* ── Fixed right zone: tools (pill) + primary actions ─────────────── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '0 8px',
        flexShrink: 0,
        borderLeft: '1px solid var(--color-border, #e5e7eb)',
      }}>
        {/* View / data tools */}
        <Group label={tt('groupView')}>
          {(onExportJson || onImportJson) && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onImportJson?.(f); }}
              />
              <ToolMenu
                triggerIcon="pi pi-file"
                tooltip={tt('fileMenu')}
                options={[
                  ...(onExportJson ? [{ icon: 'pi pi-download', label: tt('exportJson'), onSelect: onExportJson }] : []),
                  ...(onImportJson ? [{ icon: 'pi pi-upload', label: tt('importJson'), onSelect: () => fileInputRef.current?.click() }] : []),
                ]}
              />
            </>
          )}
          {onToggleAssistant && (
            <Btn icon="pi pi-sparkles" severity="secondary" tooltip={tt('aiAssistant')}
              tooltipOptions={{ position: 'bottom' }}
              style={assistantOpen ? { color: 'var(--color-primary, #6366f1)' } : undefined}
              onClick={onToggleAssistant}
            />
          )}
          <Btn icon="pi pi-question" severity="secondary" tooltip={tt('shortcuts')}
            tooltipOptions={{ position: 'bottom' }}
            onClick={onShowShortcuts}
          />
          <Btn icon="pi pi-database" severity="secondary" tooltip={tt('datasources')}
            tooltipOptions={{ position: 'bottom' }}
            onClick={onOpenData}
          />
          <Btn icon="pi pi-eye" severity="secondary" tooltip={tt('preview')}
            tooltipOptions={{ position: 'bottom' }}
            onClick={onPreview}
          />
        </Group>

        {/* Primary actions: publish state machine + save */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {canPublish && (
            !isPublished ? (
              /* Draft state: never published → publish */
              <Button
                label={tt('publish')}
                icon="pi pi-send"
                size="small"
                severity="success"
                loading={publishing}
                disabled={publishing}
                style={{ height: 30, padding: '0 12px', flexShrink: 0, fontSize: 12, fontWeight: 600 }}
                tooltip={tt('publishTooltip')}
                tooltipOptions={{ position: 'bottom' }}
                onClick={onPublish}
              />
            ) : hasUnpublishedChanges ? (
              /* Published, but the draft diverged → publish updates */
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <Button
                  label={tt('publishChanges')}
                  icon="pi pi-cloud-upload"
                  size="small"
                  severity="warning"
                  loading={publishing}
                  disabled={publishing}
                  style={{ height: 30, padding: '0 12px', flexShrink: 0, fontSize: 12, fontWeight: 600 }}
                  tooltip={tt('publishChangesTooltip')}
                  tooltipOptions={{ position: 'bottom' }}
                  onClick={onPublish}
                />
                <Button
                  icon="pi pi-times-circle"
                  size="small"
                  severity="secondary"
                  text
                  style={{ height: 26, width: 26, padding: 0, flexShrink: 0, color: 'var(--color-muted, #6b7280)' }}
                  tooltip={tt('unpublishTooltip')}
                  tooltipOptions={{ position: 'bottom' }}
                  onClick={onUnpublish}
                />
              </div>
            ) : (
              /* Published & in sync with the served snapshot: badge + unpublish */
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  height: 26, padding: '0 10px', borderRadius: 99,
                  background: 'color-mix(in srgb, var(--color-success, #16a34a) 18%, var(--color-surface, #fff))',
                  color: 'var(--color-success, #16a34a)',
                  fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap',
                }}>
                  <i className="pi pi-check-circle" style={{ fontSize: 10 }} />
                  {tt('published')}
                </span>
                <Button
                  icon="pi pi-times-circle"
                  size="small"
                  severity="secondary"
                  text
                  style={{ height: 26, width: 26, padding: 0, flexShrink: 0, color: 'var(--color-muted, #6b7280)' }}
                  tooltip={tt('unpublishTooltip')}
                  tooltipOptions={{ position: 'bottom' }}
                  onClick={onUnpublish}
                />
              </div>
            )
          )}
          <Button
            icon="pi pi-save"
            size="small"
            style={{ height: 30, width: 34, padding: 0, flexShrink: 0 }}
            loading={saveStatus === 'saving'}
            tooltip={tt('save')}
            tooltipOptions={{ position: 'bottom' }}
            onClick={onSave}
          />
        </div>
      </div>
    </div>
  );
}
