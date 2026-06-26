'use client';
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { DatasourceModal } from '@/components/reports/data-builder/DatasourceModal';
import type { CanvasState, CanvasElement, Datasource, ParameterDef } from '@ga10/shared';
import { hasSignatureField, lintCanvas, parseEnvelope } from '@ga10/shared';
import { LintPanel } from './lint/LintPanel';
import { CommandPalette, type PaletteCommand } from './CommandPalette';
import { useReportCanvas } from '@/hooks/useReportCanvas';
import { ReportCanvas } from './canvas/ReportCanvas';
import { LayersPanel } from './layers/LayersPanel';
import { DesignerToolbar } from './toolbar/DesignerToolbar';
import { DataLineagePanel } from './lineage/DataLineagePanel';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';
import { DesignerOnboarding } from './DesignerOnboarding';
import { AiProposalDrawer } from './AiProposalDrawer';
import { useReportKeyboard } from '@/hooks/useReportKeyboard';
import { ComponentPalette } from './palette/ComponentPalette';
import { AiAssistantDrawer } from './AiAssistantDrawer';
import { normalizedDatasourceId } from './datasource-binding';

// Heavy panels code-split out of the initial designer bundle. PropertiesPanel
// (~2300 lines) is always mounted, so its placeholder reserves the panel width
// to avoid a layout shift; LivePreviewPanel only mounts when preview is opened.
const PropertiesPanel = dynamic(() => import('./properties/PropertiesPanel').then((m) => m.PropertiesPanel), {
  ssr: false,
  loading: () => <div style={{ width: 300, flexShrink: 0, borderLeft: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)' }} />,
});
const LivePreviewPanel = dynamic(() => import('./preview/LivePreviewPanel').then((m) => m.LivePreviewPanel), { ssr: false });

interface DesignerWorkspaceProps {
  templateId: string;
  templateName: string;
  templateVersion?: string;
  isPublished?: boolean;
  initialCanvasState?: CanvasState;
  initialDatasources?: Datasource[];
  // The snapshot currently served to end users (null until first publish). Used
  // to detect when the live draft has diverged → toolbar shows "Publish changes".
  publishedCanvasState?: CanvasState | null;
  publishedDatasources?: Datasource[] | null;
  canPublish?: boolean;
  onSaveCanvas: (state: CanvasState, datasources: Datasource[]) => Promise<void>;
  // Returns the new version string so the toolbar label updates without a reload.
  onPublish?: () => Promise<string | void>;
  onUnpublish?: () => Promise<void>;
}

// Own confirm group so confirmDialog() targets ONLY this designer's scoped
// <ConfirmDialog>, not the app-wide unscoped ones (e.g. the bug reporter).
const DESIGNER_CONFIRM_GROUP = 'reports-designer-confirm';

export function DesignerWorkspace({
  templateId,
  templateName,
  templateVersion,
  isPublished: isPublishedProp = false,
  initialCanvasState,
  initialDatasources = [],
  publishedCanvasState = null,
  publishedDatasources = null,
  canPublish,
  onSaveCanvas,
  onPublish,
  onUnpublish,
}: DesignerWorkspaceProps) {
  const t = useTranslations('reports.designer.workspace');
  const tc = useTranslations('reports.designer.commands');
  const canvas = useReportCanvas(initialCanvasState);
  const { canvasState, dispatch, currentPage, selectedElements, gridConfig, rulerConfig, activeZone, clipboard } = canvas;

  // Effective pageId routes element actions to header/footer zone when active
  const effectivePageId =
    activeZone === 'header' ? '__header__' :
    activeZone === 'footer' ? '__footer__' :
    currentPage?.id ?? '';

  // Effective elements shown in Layers panel depends on active zone
  const effectiveElements =
    activeZone === 'header' ? (canvasState.header?.elements ?? []) :
    activeZone === 'footer' ? (canvasState.footer?.elements ?? []) :
    currentPage?.elements ?? [];

  const [zoom, setZoom] = useState(1.0);
  const [hoveredElementId, setHoveredElementId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [isPublished, setIsPublished] = useState(isPublishedProp);
  // Locally tracked version so (re)publishing bumps the toolbar label immediately
  // (the prop is fixed at page load).
  const [version, setVersion] = useState(templateVersion);
  // Publish in-flight: `publishing` drives the button UI; `publishingRef` is the
  // synchronous re-entrancy guard so rapid double/triple clicks can't fire
  // several publishes (each would create a new version) before the disable
  // re-render lands.
  const [publishing, setPublishing] = useState(false);
  const publishingRef = useRef(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showLineage, setShowLineage] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showDataSidebar, setShowDataSidebar] = useState(false);
  const [datasources, setDatasources] = useState<Datasource[]>(initialDatasources);
  const [propertiesFirstRender, setPropertiesFirstRender] = useState(true);
  // The interactive native signature field is unique per template; its presence
  // is the single source of truth for requiresInteractiveSignature (derived at save).
  const signaturePlaced = useMemo(() => hasSignatureField(canvasState), [canvasState]);
  // Pre-publish lint (#3): pure check over the live draft + its datasources.
  const lint = useMemo(() => lintCanvas(canvasState, datasources), [canvasState, datasources]);
  const [showLint, setShowLint] = useState(false);
  const [showCommands, setShowCommands] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  // "Pick an element" mode requested from the AI assistant (dim the sheet → click one).
  const [pickingElement, setPickingElement] = useState(false);
  // After a click-add, the palette sets the new element id here so the canvas
  // scrolls to its (centered) position; cleared once handled.
  const [scrollTargetId, setScrollTargetId] = useState<string | null>(null);

  const toastRef = useRef<Toast>(null);
  const prevSelectedRef = useRef<number>(0);
  // Normalize datasource bindings into the canvas so they persist through
  // save/publish (the renderer needs an explicit props.datasourceId):
  //   1. Resolve the AI `__ds__` placeholder → the first real datasource id.
  //   2. When there is exactly ONE datasource, bind data elements that carry no
  //      datasource (table/chart, or anything with a field binding) to it. The
  //      PropertiesPanel shows that single datasource as a read-only badge but
  //      never wrote it to props, so save/publish dropped the binding and the
  //      element rendered empty. Persisting it here closes that gap.
  // Idempotent (only patches elements that still need a change), so it can run on
  // every canvas/datasource change — covering both load and newly-added elements.
  useEffect(() => {
    if (!datasources[0]) return;
    const bindInList = (elements: typeof canvasState.pages[0]['elements'], pageId: string) => {
      elements.forEach((el) => {
        const target = normalizedDatasourceId(el, datasources);
        if (target) {
          dispatch({ type: 'UPDATE_ELEMENT', pageId, elementId: el.id, patch: { props: { ...el.props, datasourceId: target } } });
        }
      });
    };
    canvasState.pages.forEach((p) => { bindInList(p.elements, p.id); });
    if (canvasState.header?.elements?.length) bindInList(canvasState.header.elements, '__header__');
    if (canvasState.footer?.elements?.length) bindInList(canvasState.footer.elements, '__footer__');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasources, canvasState]);

  // Track unsaved changes — must include `datasources`, not just the canvas:
  // editing a datasource (modal / properties panel) only mutates local React
  // state, and without this the toolbar kept showing "saved", so the edit was
  // never persisted and was lost on reload.
  const savedStateRef = useRef<string>(JSON.stringify({ canvasState, datasources: initialDatasources }));
  useEffect(() => {
    const current = JSON.stringify({ canvasState, datasources });
    if (current !== savedStateRef.current) {
      setSaveStatus('unsaved');
    }
  }, [canvasState, datasources]);

  // Publish-drift tracking: when published, compare the live draft against the
  // served snapshot baseline so the toolbar can switch to "Publish changes". The
  // baseline updates on (re)publish (handlePublish) so the state clears at once.
  const publishedBaselineRef = useRef<string | null>(
    publishedCanvasState ? JSON.stringify({ canvasState: publishedCanvasState, datasources: publishedDatasources ?? [] }) : null,
  );
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState(false);
  useEffect(() => {
    if (!isPublished || !publishedBaselineRef.current) { setHasUnpublishedChanges(false); return; }
    const current = JSON.stringify({ canvasState, datasources });
    setHasUnpublishedChanges(current !== publishedBaselineRef.current);
  }, [canvasState, datasources, isPublished]);

  // Slide-in animation: trigger once when first element is selected
  useEffect(() => {
    if (selectedElements.length > 0 && prevSelectedRef.current === 0) {
      setPropertiesFirstRender(true);
      const timer = setTimeout(() => setPropertiesFirstRender(false), 200);
      return () => clearTimeout(timer);
    }
    prevSelectedRef.current = selectedElements.length;
  }, [selectedElements.length]);

  const doSave = useCallback(async () => {
    setSaveStatus('saving');
    try {
      await onSaveCanvas(canvasState, datasources);
      savedStateRef.current = JSON.stringify({ canvasState, datasources });
      setSaveStatus('saved');
      toastRef.current?.show({ severity: 'success', detail: t('saved'), life: 2000 });
    } catch (err) {
      setSaveStatus('unsaved');
      toastRef.current?.show({
        severity: 'error',
        detail: err instanceof Error ? err.message : t('saveError'),
        sticky: true,
      });
    }
  }, [canvasState, datasources, onSaveCanvas, t]);

  // Saving a draft that still has pending lint validations asks for confirmation
  // first (accept → save, cancel → abort). A clean canvas saves directly.
  const handleSave = useCallback(() => {
    if (lint.issues.length > 0) {
      confirmDialog({
        group: DESIGNER_CONFIRM_GROUP,
        header: t('confirmTitle'),
        message: t('confirmSaveMessage'),
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: t('confirmAcceptSave'),
        rejectLabel: t('cancel'),
        accept: () => { void doSave(); },
      });
      return;
    }
    void doSave();
  }, [lint, doSave, t]);

  const doPublish = useCallback(async () => {
    if (!onPublish) return;
    publishingRef.current = true;
    setPublishing(true);
    try {
      // The publish snapshot is taken server-side from the DB, so persist the
      // current draft first — otherwise it would snapshot the last saved state
      // and miss unsaved edits.
      if (saveStatus !== 'saved') {
        await onSaveCanvas(canvasState, datasources);
        savedStateRef.current = JSON.stringify({ canvasState, datasources });
        setSaveStatus('saved');
      }
      const newVersion = await onPublish();
      if (typeof newVersion === 'string') setVersion(newVersion);
      setIsPublished(true);
      // The just-published draft is now the served snapshot → clears the
      // "Publish changes" state immediately.
      publishedBaselineRef.current = JSON.stringify({ canvasState, datasources });
      setHasUnpublishedChanges(false);
      toastRef.current?.show({ severity: 'success', detail: t('published'), life: 3000 });
    } catch (err) {
      toastRef.current?.show({
        severity: 'error',
        detail: err instanceof Error ? err.message : t('publishError'),
        sticky: true,
      });
    } finally {
      publishingRef.current = false;
      setPublishing(false);
    }
  }, [onPublish, onSaveCanvas, canvasState, datasources, saveStatus, t]);

  const handlePublish = useCallback(() => {
    // Re-entrancy guard: ignore clicks while a publish is already running.
    if (!onPublish || publishingRef.current) return;
    // Hard gate: validation ERRORS block publish and are surfaced (the server
    // enforces the same check as the real safety net).
    if (lint.errorCount > 0) {
      setShowLint(true);
      toastRef.current?.show({ severity: 'warn', detail: t('lintBlocked'), life: 4000 });
      return;
    }
    // Soft validations (warnings) → confirm before publishing with them pending.
    if (lint.warningCount > 0) {
      confirmDialog({
        group: DESIGNER_CONFIRM_GROUP,
        header: t('confirmTitle'),
        message: t('confirmPublishMessage'),
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: t('confirmAcceptPublish'),
        rejectLabel: t('cancel'),
        accept: () => { void doPublish(); },
      });
      return;
    }
    void doPublish();
  }, [onPublish, lint, doPublish, t]);

  const handleUnpublish = useCallback(async () => {
    if (!onUnpublish) return;
    try {
      await onUnpublish();
      setIsPublished(false);
      toastRef.current?.show({ severity: 'info', detail: t('unpublished'), life: 3000 });
    } catch (err) {
      toastRef.current?.show({
        severity: 'error',
        detail: err instanceof Error ? err.message : t('unpublishError'),
        sticky: true,
      });
    }
  }, [onUnpublish]);

  // Datasource modal "Save Changes": apply the edit to local state (which now
  // flips the doc to "unsaved" so it persists on the next Save), then close the
  // modal and confirm — otherwise the modal stayed open with no feedback and the
  // edit looked like it did nothing.
  const handleDatasourceSave = useCallback((ds: Datasource) => {
    setDatasources((prev) => (prev.length > 0 ? [ds, ...prev.slice(1)] : [ds]));
    setShowDataSidebar(false);
    toastRef.current?.show({ severity: 'success', detail: t('datasourceUpdated'), life: 2500 });
  }, [t]);

  const notifySignatureBlocked = useCallback(() => {
    toastRef.current?.show({ severity: 'warn', detail: t('docusealSignatureOnlyOne'), life: 3000 });
  }, [t]);

  // Stable so ReportCanvas's scroll effect doesn't re-fire on unrelated renders.
  const handleScrolledToElement = useCallback(() => setScrollTargetId(null), []);

  // ── Export / import canvas JSON ───────────────────────────────────────────────
  // Shared apply path (used by the toolbar import + the AI assistant JSON import):
  // swap the canvas (undoable) and restore datasources, marking the doc unsaved.
  const applyImportedCanvas = useCallback((cs: CanvasState, ds: Datasource[]) => {
    dispatch({ type: 'REPLACE_CANVAS', canvas: cs });
    setDatasources(ds);
    setSaveStatus('unsaved');
  }, [dispatch]);

  const handleExportJson = useCallback(() => {
    const envelope = {
      generator: 'Gallium Reports Canvas',
      version: '1',
      exportedAt: new Date().toISOString(),
      templateName,
      schemaVersion: canvasState.schemaVersion,
      canvasState,
      datasources,
    };
    const slug = (templateName || 'reporte').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'reporte';
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}_canvas.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toastRef.current?.show({ severity: 'success', detail: t('exported'), life: 2000 });
  }, [canvasState, datasources, templateName, t]);

  const handleImportJson = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = parseEnvelope(String(reader.result ?? ''));
      if (!res.ok) {
        const key = res.error === 'invalid_json' ? 'importErrInvalidJson' : res.error === 'unsupported_version' ? 'importErrVersion' : 'importErrSchema';
        toastRef.current?.show({ severity: 'error', detail: t(key), sticky: true });
        return;
      }
      // Destructive (datasources aren't on the canvas undo stack) → confirm first.
      confirmDialog({
        group: DESIGNER_CONFIRM_GROUP,
        header: t('importConfirmTitle'),
        message: t('importConfirmMessage'),
        icon: 'pi pi-exclamation-triangle',
        acceptLabel: t('importConfirmAccept'),
        rejectLabel: t('cancel'),
        accept: () => {
          applyImportedCanvas(res.canvasState, res.datasources);
          toastRef.current?.show({ severity: 'success', detail: t('imported'), life: 2500 });
        },
      });
    };
    reader.readAsText(file);
  }, [applyImportedCanvas, t]);

  const handleSelectElement = useCallback((id: string, multi: boolean) => {
    const current = canvasState.selectedElementIds;
    if (multi) {
      const next = current.includes(id) ? current.filter((i) => i !== id) : [...current, id];
      dispatch({ type: 'SET_SELECTION', elementIds: next });
    } else {
      dispatch({ type: 'SET_SELECTION', elementIds: [id] });
    }
  }, [canvasState.selectedElementIds, dispatch]);

  // Command palette (#5): the common designer actions, mapped to dispatch/UI.
  const pageId = currentPage?.id;
  const sel = canvasState.selectedElementIds;
  const commands = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = [
      { id: 'save', icon: 'pi-save', label: tc('save'), run: handleSave },
      { id: 'preview', icon: 'pi-eye', label: tc('preview'), run: () => setShowPreview((v) => !v) },
      { id: 'undo', icon: 'pi-undo', label: tc('undo'), run: () => dispatch({ type: 'UNDO' }) },
      { id: 'redo', icon: 'pi-refresh', label: tc('redo'), run: () => dispatch({ type: 'REDO' }) },
      {
        id: 'selectAll', icon: 'pi-th-large', label: tc('selectAll'),
        run: () => {
          if (!pageId) return;
          const p = canvasState.pages.find((pp) => pp.id === pageId);
          dispatch({ type: 'SET_SELECTION', elementIds: p?.elements.map((e) => e.id) ?? [] });
        },
      },
      { id: 'addPage', icon: 'pi-plus', label: tc('addPage'), run: () => dispatch({ type: 'ADD_PAGE' }) },
      { id: 'openData', icon: 'pi-database', label: tc('openData'), run: () => setShowDataSidebar(true) },
      { id: 'toggleLint', icon: 'pi-check-circle', label: tc('toggleLint'), run: () => setShowLint((v) => !v) },
      { id: 'shortcuts', icon: 'pi-question-circle', label: tc('shortcuts'), run: () => setShowShortcuts(true) },
    ];
    if (pageId && sel.length > 0) {
      list.push(
        { id: 'duplicate', icon: 'pi-clone', label: tc('duplicate'), run: () => { if (sel[0]) dispatch({ type: 'DUPLICATE_ELEMENT', pageId, elementId: sel[0] }); } },
        { id: 'deleteEl', icon: 'pi-trash', label: tc('deleteEl'), run: () => dispatch({ type: 'DELETE_ELEMENT', pageId, elementIds: sel }) },
        { id: 'bringToFront', icon: 'pi-arrow-up', label: tc('bringToFront'), run: () => { if (sel[0]) dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: sel[0], direction: 'bring-to-front' }); } },
        { id: 'sendToBack', icon: 'pi-arrow-down', label: tc('sendToBack'), run: () => { if (sel[0]) dispatch({ type: 'CHANGE_Z_ORDER', pageId, elementId: sel[0], direction: 'send-to-back' }); } },
      );
    }
    if (canPublish) list.push({ id: 'publish', icon: 'pi-cloud-upload', label: tc('publish'), run: () => { void handlePublish(); } });
    return list;
  }, [tc, handleSave, handlePublish, dispatch, pageId, sel, canvasState, canPublish]);

  // Keyboard shortcuts
  useReportKeyboard({
    dispatch,
    canvasState,
    currentPageId: currentPage?.id ?? null,
    selectedIds: canvasState.selectedElementIds,
    onSave: handleSave,
    onPreview: () => setShowPreview(true),
    onZoomIn: () => setZoom((z) => Math.min(4, z + 0.1)),
    onZoomOut: () => setZoom((z) => Math.max(0.25, z - 0.1)),
    onFitToPage: () => setZoom(0.85),
    onShowShortcuts: () => setShowShortcuts(true),
    onCommandPalette: () => setShowCommands(true),
  });

  // Warn before unload with unsaved changes
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (saveStatus === 'unsaved') {
        e.preventDefault();
        e.returnValue = '';
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [saveStatus]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', position: 'relative' }}>
      <Toast ref={toastRef} />
      <ConfirmDialog group={DESIGNER_CONFIRM_GROUP} />

      {/* Toolbar */}
      <DesignerToolbar
        canvas={canvas}
        zoom={zoom}
        onZoomChange={setZoom}
        onSave={handleSave}
        onPreview={() => setShowPreview((v) => !v)}
        isPublished={isPublished}
        hasUnpublishedChanges={hasUnpublishedChanges}
        publishing={publishing}
        onPublish={canPublish ? handlePublish : undefined}
        onUnpublish={canPublish ? handleUnpublish : undefined}
        onOpenData={() => setShowDataSidebar(true)}
        saveStatus={saveStatus}
        templateName={templateName}
        templateVersion={version}
        canPublish={canPublish}
        onShowShortcuts={() => setShowShortcuts(true)}
        datasources={datasources}
        onToggleAssistant={() => setShowAssistant((v) => !v)}
        assistantOpen={showAssistant}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
      />

      {/* Main area: palette + layers + canvas + properties */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <div data-onboarding="toolbar-elements" style={{ display: 'flex', height: '100%', flexShrink: 0 }}>
          <ComponentPalette
            pageId={effectivePageId}
            dispatch={dispatch}
            signaturePlaced={signaturePlaced}
            onBlockedAdd={notifySignatureBlocked}
            onElementClickAdded={setScrollTargetId}
          />
        </div>
        <LayersPanel
          elements={effectiveElements}
          selectedIds={canvasState.selectedElementIds}
          hoveredId={hoveredElementId}
          pageId={effectivePageId}
          dispatch={dispatch}
          onSelectElement={handleSelectElement}
          onHoverElement={setHoveredElementId}
        />
        <div style={{ flex: 1, height: '100%', display: 'flex', minWidth: 0 }}>
          {/* Center: Canvas — flex:1. Properties is a fixed, collapsible panel
              beside it (like Components/Layers), so it can be made thinner. */}
          <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', display: 'flex' }}>
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', minWidth: 0 }}>
              <div data-onboarding="canvas" style={{ flex: 1, overflow: 'hidden', display: 'flex', minWidth: 0, position: 'relative' }}>
                <ReportCanvas
                  canvasState={canvasState}
                  dispatch={dispatch}
                  gridConfig={gridConfig}
                  rulerConfig={rulerConfig}
                  hoveredElementId={hoveredElementId}
                  onHoverElement={setHoveredElementId}
                  zoom={zoom}
                  onZoomChange={setZoom}
                  activeZone={activeZone}
                  onDropNewElement={(element: CanvasElement, pageId: string) => {
                    if (element.type === 'signature-field' && signaturePlaced) {
                      notifySignatureBlocked();
                      return;
                    }
                    dispatch({ type: 'ADD_ELEMENT', pageId, element });
                  }}
                  clipboard={clipboard}
                  datasources={datasources}
                  scrollToElementId={scrollTargetId}
                  onScrolledToElement={handleScrolledToElement}
                  picking={pickingElement}
                  onPicked={(id) => { dispatch({ type: 'SET_SELECTION', elementIds: [id] }); setPickingElement(false); }}
                  onCancelPick={() => setPickingElement(false)}
                />

                {/* Preview panel — absolute overlay on the canvas's right edge so it
                    never resizes the canvas/Properties split (was pushing Properties
                    to half-screen when opened with Properties already open). */}
                {showPreview && (
                  <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 320, maxWidth: '60%', zIndex: 5, flexShrink: 0, borderLeft: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '-4px 0 16px rgba(0,0,0,0.08)' }}>
                    <div style={{ padding: '4px 8px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                      {t('previewHeader')}
                      <button type="button" onClick={() => setShowPreview(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 2 }}>
                        <i className="pi pi-times" style={{ fontSize: 10 }} />
                      </button>
                    </div>
                    <div style={{ flex: 1, overflow: 'hidden' }}>
                      <LivePreviewPanel
                        canvasState={canvasState}
                        selectedElementIds={canvasState.selectedElementIds}
                        templateId={templateId}
                        datasources={datasources}
                      />
                    </div>
                  </div>
                )}

                {/* AI assistant — toggleable right-side drawer (prompt, proposal,
                    errors, document import + per-session action history). */}
                <AiAssistantDrawer
                  canvasState={canvasState}
                  templateId={templateId}
                  onApply={(next) => dispatch({ type: 'REPLACE_CANVAS', canvas: next })}
                  visible={showAssistant}
                  onClose={() => { setShowAssistant(false); setPickingElement(false); }}
                  pickingElement={pickingElement}
                  onRequestPick={() => setPickingElement(true)}
                  onImportCanvas={applyImportedCanvas}
                  datasources={datasources}
                />
              </div>

              {/* Data lineage (bottom panel) */}
              {showLineage && (
                <div style={{ height: 200, flexShrink: 0, borderTop: '1px solid var(--color-border)', overflow: 'hidden' }}>
                  <DataLineagePanel
                    canvasState={canvasState}
                    selectedElementIds={canvasState.selectedElementIds}
                    datasources={datasources}
                    dispatch={dispatch}
                    onClose={() => setShowLineage(false)}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Right: Properties — fixed-width collapsible panel (manages its own width) */}
          <div data-onboarding="properties-panel" style={{ display: 'flex', height: '100%', flexShrink: 0 }}>
            <PropertiesPanel
              selectedElements={selectedElements}
              pageId={effectivePageId}
              dispatch={dispatch}
              firstRender={propertiesFirstRender}
              datasources={datasources}
              onUpdateDatasource={(ds) => setDatasources((prev) => prev.map((d) => (d.id === ds.id ? ds : d)))}
            />
          </div>
        </div>
      </div>

      {/* Pre-publish lint (#3): floating status pill (bottom-center, more visible
          than the old bottom-left spot) + issues panel. */}
      {lint.issues.length > 0 && (
        <button
          type="button"
          onClick={() => setShowLint((v) => !v)}
          aria-label={t('lint.pill')}
          style={{
            position: 'absolute',
            bottom: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 30,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 20,
            border: `1px solid ${lint.errorCount > 0 ? 'var(--color-danger)' : 'var(--color-warning)'}`,
            background: lint.errorCount > 0
              ? 'color-mix(in srgb, var(--color-danger) 12%, var(--color-surface))'
              : 'color-mix(in srgb, var(--color-warning) 14%, var(--color-surface))',
            color: lint.errorCount > 0 ? 'var(--color-danger)' : 'var(--color-warning)',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
            boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
          }}
        >
          <i className={`pi ${lint.errorCount > 0 ? 'pi-exclamation-triangle' : 'pi-info-circle'}`} style={{ fontSize: 13 }} />
          <span>{t('lint.title')}</span>
          <span style={{ fontWeight: 700 }}>{lint.errorCount + lint.warningCount}</span>
        </button>
      )}
      {showLint && lint.issues.length > 0 && (
        <LintPanel
          result={lint}
          onClose={() => setShowLint(false)}
          onSelectIssue={(issue) => {
            if (issue.pageId) dispatch({ type: 'SELECT_PAGE', pageId: issue.pageId });
            if (issue.elementId) dispatch({ type: 'SET_SELECTION', elementIds: [issue.elementId] });
          }}
        />
      )}

      {/* Command palette (Ctrl+K) */}
      <CommandPalette
        visible={showCommands}
        onHide={() => setShowCommands(false)}
        commands={commands}
        placeholder={tc('placeholder')}
        emptyText={tc('empty')}
      />

      {/* AI proposal panel — shown when arriving from the wizard's AI path */}
      <AiProposalDrawer templateId={templateId} />

      {/* Modals */}
      <KeyboardShortcutsModal visible={showShortcuts} onHide={() => setShowShortcuts(false)} />
      <DesignerOnboarding />

      {/* Datasource modal — single datasource view (multi-DS support stays in DatasourceManager for a future phase) */}
      <DatasourceModal
        visible={showDataSidebar}
        datasource={datasources[0] ?? null}
        onSave={handleDatasourceSave}
        onHide={() => setShowDataSidebar(false)}
      />
    </div>
  );
}
