'use client';

// Report Designer — the authoring workspace.
//
// RD-1. The full-page designer body: a toolbar (name, save, publish, AI,
// preview toggle), the element palette, the banded canvas, and the inspector.
// Owns the single @dnd-kit DndContext shared by the palette draggables and the
// band droppables, and the design/preview view toggle.
//
// Network: TanStack Query for data-source metadata + the create/update/publish
// mutations. Wires the canvas controller (useReportCanvas) to the save flow.

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Tag } from 'primereact/tag';
import type {
  BandKind,
  ColumnMeta,
  ReportCanvas,
  ReportElementType,
} from '@ga10/shared';
import { ApiError } from '@/lib/api/client';
import {
  createDefinition,
  listDefinitions,
  publishDefinition,
  updateDefinition,
  type ReportDefinition,
} from '@/lib/api/report-definition';
import { listDataSources, suggestLayout } from '@/lib/api/report-designer';
import type { SubreportOption } from './binding';
import { ReportCanvasView } from './canvas';
import { ElementInspector } from './inspector';
import { ElementPalette, type PaletteDragData } from './palette';
import { PreviewPane } from './preview';
import type { CanvasElementDragData } from './canvas/CanvasElement';
import {
  useReportCanvas,
  type ElementAddress,
} from './useReportCanvas';
import { QueryBuilderDialog } from './datasource/QueryBuilderDialog';
import { useQueryDefinitionColumns } from './datasource/useQueryBuilder';

interface DesignerWorkspaceProps {
  /** The loaded definition, or null for the `new` (unsaved) report. */
  definition: ReportDefinition | null;
  /** The starting canvas — blank, a clone, or a loaded definition's canvas. */
  initialCanvas: ReportCanvas;
  featureQueryBuilder?: boolean;
}

type ViewMode = 'design' | 'preview';

/** All band kinds, in render order — used to resolve drop targets. */
const BAND_KINDS: BandKind[] = [
  'title',
  'pageHeader',
  'detail',
  'summary',
  'pageFooter',
];

function bandKindFromOverId(overId: string): BandKind | null {
  if (!overId.startsWith('band-')) return null;
  const kind = overId.slice('band-'.length);
  return BAND_KINDS.includes(kind as BandKind) ? (kind as BandKind) : null;
}

/**
 * The designer workspace. Hosts the canvas controller, the DnD wiring, and the
 * save / publish / AI-generate flows.
 */
export function DesignerWorkspace({
  definition,
  initialCanvas,
  featureQueryBuilder,
}: DesignerWorkspaceProps) {
  const t = useTranslations('reportDesigner.designer');
  const router = useRouter();
  const controller = useReportCanvas(initialCanvas);
  const { canvas } = controller;

  const [name, setName] = useState(definition?.name ?? '');
  const [view, setView] = useState<ViewMode>('design');
  const [selected, setSelected] = useState<ElementAddress | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [nameError, setNameError] = useState(false);
  const [def, setDef] = useState<ReportDefinition | null>(definition);
  const [queryBuilderOpen, setQueryBuilderOpen] = useState(false);

  const dataSourcesQuery = useQuery({
    queryKey: ['report-data-sources'],
    queryFn: listDataSources,
  });
  const dataSources = useMemo(
    () => dataSourcesQuery.data ?? [],
    [dataSourcesQuery.data],
  );

  const primaryQueryKey = canvas.dataSources[0]?.queryKey ?? '';
  const customQueryId = primaryQueryKey.startsWith('custom:')
    ? primaryQueryKey.split(':')[1] || null
    : null;

  const { data: customColumns } = useQueryDefinitionColumns(customQueryId);

  /** Column metadata indexed by the canvas's `DataSource.id`. */
  const columnsBySource = useMemo<Record<string, ColumnMeta[]>>(() => {
    const map: Record<string, ColumnMeta[]> = {};
    for (const ds of canvas.dataSources) {
      if (ds.queryKey.startsWith('custom:')) {
        map[ds.id] = customColumns ?? [];
      } else {
        const meta = dataSources.find((d) => d.queryKey === ds.queryKey);
        map[ds.id] = meta?.columns ?? [];
      }
    }
    return map;
  }, [canvas.dataSources, dataSources, customColumns]);

  /** Other saved reports — embeddable as one-level subreports (SD-5). */
  const definitionsQuery = useQuery({
    queryKey: ['report-definitions-list'],
    queryFn: () => listDefinitions({ limit: 100 }),
  });
  const availableReports = useMemo<SubreportOption[]>(
    () =>
      (definitionsQuery.data?.rows ?? [])
        .filter((r) => r.id !== def?.id)
        .map((r) => ({ id: r.id, name: r.name })),
    [definitionsQuery.data, def?.id],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor),
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const overId = event.over?.id;
      if (!overId) return;
      const targetBand = bandKindFromOverId(String(overId));
      if (!targetBand) return;
      const data = event.active.data.current as
        | PaletteDragData
        | CanvasElementDragData
        | undefined;
      if (!data) return;

      if (data.source === 'palette') {
        const id = controller.addElement(
          targetBand,
          data.elementType as ReportElementType,
        );
        setSelected({ bandKind: targetBand, elementId: id });
        return;
      }
      if (data.source === 'canvas' && data.bandKind !== targetBand) {
        controller.moveElementToBand(
          { bandKind: data.bandKind, elementId: data.elementId },
          targetBand,
        );
        setSelected({ bandKind: targetBand, elementId: data.elementId });
      }
    },
    [controller],
  );

  /** Click-to-add fallback: drop onto the title band by default. */
  const handlePaletteAdd = useCallback(
    (type: ReportElementType) => {
      const id = controller.addElement(selected?.bandKind ?? 'title', type);
      setSelected({
        bandKind: selected?.bandKind ?? 'title',
        elementId: id,
      });
    },
    [controller, selected],
  );

  const saveMutation = useMutation({
    mutationFn: async (): Promise<ReportDefinition> => {
      if (def) {
        return updateDefinition(def.id, {
          name,
          queryKey: primaryQueryKey,
          canvas,
        });
      }
      return createDefinition({
        name,
        queryKey: primaryQueryKey,
        canvas,
        kind: 'report',
      });
    },
    onSuccess: (saved) => {
      controller.markClean();
      setDef(saved);
      if (!definition) router.replace(`/reports-builder/${saved.id}`);
    },
    onError: (e) => {
      setSaveError(e instanceof ApiError ? e.code : (e as Error).message);
    },
  });

  const publishMutation = useMutation({
    mutationFn: () => {
      if (!def) throw new Error('not_saved');
      return publishDefinition(def.id);
    },
    onSuccess: (saved) => setDef(saved),
    onError: (e) => {
      setSaveError(e instanceof ApiError ? e.code : (e as Error).message);
    },
  });

  const aiMutation = useMutation({
    mutationFn: () => suggestLayout(primaryQueryKey),
    onSuccess: (suggested) => {
      controller.replaceCanvas(suggested);
      setSelected(null);
    },
  });

  function handleSave() {
    if (!name.trim()) {
      setNameError(true);
      return;
    }
    setNameError(false);
    setSaveError(null);
    saveMutation.mutate();
  }

  const isPublished = def?.status === 'published';

  return (
    <div className="flex h-[calc(100vh-0px)] flex-col overflow-hidden">
      {/* Toolbar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] px-5 py-2">
        <div className="flex items-center gap-3">
          <Link
            href="/reports-builder"
            className="whitespace-nowrap text-[13px] text-[var(--color-muted)] no-underline hover:underline"
          >
            <i className="pi pi-arrow-left me-1" aria-hidden />
            {t('back')}
          </Link>
          <InputText
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('namePlaceholder')}
            aria-label={t('namePlaceholder')}
            className={`min-w-[220px] font-semibold ${nameError ? 'p-invalid' : ''}`}
          />
          {def && (
            <Tag
              value={`${isPublished ? t('published') : t('unsaved')} · v${def.version}`}
              severity={isPublished ? 'success' : 'warning'}
            />
          )}
          {controller.dirty && (
            <span className="text-[11px] font-medium text-[#b45309]">
              {t('unsaved')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {featureQueryBuilder && primaryQueryKey.startsWith('custom:') && (
            <Button
              type="button"
              icon="pi pi-database"
              label={t('editDataSource')}
              size="small"
              text
              onClick={() => setQueryBuilderOpen(true)}
            />
          )}
          <Button
            type="button"
            icon="pi pi-sparkles"
            label={t('generateAi')}
            size="small"
            text
            disabled={!primaryQueryKey || aiMutation.isPending}
            loading={aiMutation.isPending}
            onClick={() => aiMutation.mutate()}
          />
          <Button
            type="button"
            icon={view === 'design' ? 'pi pi-eye' : 'pi pi-pencil'}
            label={view === 'design' ? t('previewToggle') : t('designToggle')}
            size="small"
            text
            onClick={() =>
              setView((v) => (v === 'design' ? 'preview' : 'design'))
            }
          />
          {def && !isPublished && (
            <Button
              type="button"
              label={t('publish')}
              icon="pi pi-send"
              size="small"
              outlined
              loading={publishMutation.isPending}
              onClick={() => publishMutation.mutate()}
            />
          )}
          <Button
            type="button"
            label={
              saveMutation.isPending
                ? t('saving')
                : def
                  ? t('save')
                  : t('create')
            }
            icon="pi pi-save"
            size="small"
            loading={saveMutation.isPending}
            onClick={handleSave}
          />
        </div>
      </header>

      {nameError && (
        <p className="m-0 shrink-0 border-b border-[#fecaca] bg-[#fef2f2] px-5 py-1.5 text-[13px] text-[var(--color-danger)]">
          {t('nameRequired')}
        </p>
      )}
      {saveError && (
        <p className="m-0 shrink-0 border-b border-[#fecaca] bg-[#fef2f2] px-5 py-1.5 text-[13px] text-[var(--color-danger)]">
          {t('saveError')}
        </p>
      )}

      {/* Body */}
      {view === 'preview' ? (
        <PreviewPane definitionId={def?.id ?? 'new'} canvas={canvas} />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragEnd={handleDragEnd}
        >
          <div className="flex flex-1 overflow-hidden">
            <ElementPalette onAdd={handlePaletteAdd} />
            <ReportCanvasView
              controller={controller}
              columnsBySource={columnsBySource}
              dataSources={dataSources}
              selectedElementId={selected?.elementId ?? null}
              onSelectElement={setSelected}
            />
            <ElementInspector
              controller={controller}
              columnsBySource={columnsBySource}
              availableReports={availableReports}
              selected={selected}
              onReassign={setSelected}
            />
          </div>
        </DndContext>
      )}

      {featureQueryBuilder && (
        <QueryBuilderDialog
          visible={queryBuilderOpen}
          onHide={() => setQueryBuilderOpen(false)}
          definitionId={customQueryId}
          onConfirm={() => {
            // Recalculating custom query columns happens automatically
          }}
        />
      )}
    </div>
  );
}
