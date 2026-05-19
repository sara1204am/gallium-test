'use client';

// Report Designer — one band of the canvas.
//
// RD-1. A fixed-height, free-position element surface (REPORT_DESIGNER §4).
// `title`/`summary` render once, `pageHeader`/`pageFooter` per page, `detail`
// repeats per data row. The band is a @dnd-kit droppable — palette items and
// canvas elements drop here. Height + (for detail) `repeatsOver` are editable.

import { useDroppable } from '@dnd-kit/core';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';
import type { Band, ColumnMeta, ReportCanvas } from '@ga10/shared';
import type { DataSourceMeta } from '@/lib/api/report-designer';
import { CanvasElement } from '../canvas/CanvasElement';

interface CanvasBandProps {
  band: Band;
  canvas: ReportCanvas;
  columnsBySource: Record<string, ColumnMeta[]>;
  dataSources: DataSourceMeta[];
  selectedElementId: string | null;
  onSelectElement: (elementId: string | null) => void;
  onRemoveElement: (elementId: string) => void;
  onResizeElement: (elementId: string, w: number, h: number) => void;
  onHeightChange: (height: number) => void;
  onRepeatsOverChange: (dataSourceId: string | undefined) => void;
}

/** Localised band name for a band kind. */
function bandLabel(t: ReturnType<typeof useTranslations>, kind: Band['kind']): string {
  return t(kind);
}

/**
 * One band on the designer canvas: a labelled, fixed-height droppable strip
 * with a height control and (for `detail`) a repeats-over picker.
 */
export function CanvasBand({
  band,
  canvas,
  columnsBySource,
  dataSources,
  selectedElementId,
  onSelectElement,
  onRemoveElement,
  onResizeElement,
  onHeightChange,
  onRepeatsOverChange,
}: CanvasBandProps) {
  const t = useTranslations('reportDesigner.bands');
  const tc = useTranslations('reportDesigner.canvas');
  const { setNodeRef, isOver } = useDroppable({
    id: `band-${band.kind}`,
    data: { bandKind: band.kind },
  });

  const repeatsOptions = canvas.dataSources.map((ds) => {
    const meta = dataSources.find((d) => d.queryKey === ds.queryKey);
    return { label: meta?.label ?? ds.queryKey, value: ds.id };
  });

  return (
    <section
      className="flex flex-col"
      data-testid={`canvas-band-${band.kind}`}
      aria-label={bandLabel(t, band.kind)}
    >
      <div className="flex items-center justify-between gap-2 border-y border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1">
        <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--color-muted)]">
          {bandLabel(t, band.kind)}
        </span>
        <div className="flex items-center gap-3">
          {band.kind === 'detail' && (
            <label className="flex items-center gap-1 text-[11px] text-[var(--color-muted)]">
              {t('repeatsOver')}
              <Dropdown
                value={band.repeatsOver ?? null}
                options={repeatsOptions}
                onChange={(e) =>
                  onRepeatsOverChange((e.value as string | null) ?? undefined)
                }
                placeholder="—"
                className="!h-7 !text-[11px]"
                pt={{ input: { className: '!py-0.5 !text-[11px]' } }}
              />
            </label>
          )}
          <label className="flex items-center gap-1 text-[11px] text-[var(--color-muted)]">
            {t('heightLabel')}
            <InputNumber
              value={band.height}
              onValueChange={(e) => onHeightChange(e.value ?? band.height)}
              min={8}
              max={1200}
              showButtons={false}
              inputClassName="!w-16 !py-0.5 !text-[11px]"
              aria-label={`${bandLabel(t, band.kind)} ${t('heightLabel')}`}
            />
          </label>
        </div>
      </div>

      <div
        ref={setNodeRef}
        onClick={() => onSelectElement(null)}
        className="relative overflow-hidden"
        style={{
          height: band.height,
          backgroundColor: isOver
            ? 'color-mix(in srgb, var(--color-primary) 8%, #f8fafc)'
            : '#f8fafc',
          backgroundImage:
            'radial-gradient(#cbd5e1 1px, transparent 1px)',
          backgroundSize: '16px 16px',
          outline: isOver ? '2px dashed var(--color-primary)' : 'none',
          outlineOffset: '-2px',
        }}
      >
        {band.elements.length === 0 && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-[var(--color-muted)]">
            {tc('bandEmpty')}
          </span>
        )}
        {band.elements.map((el) => (
          <CanvasElement
            key={el.id}
            element={el}
            bandKind={band.kind}
            canvas={canvas}
            columnsBySource={columnsBySource}
            selected={el.id === selectedElementId}
            onSelect={onSelectElement}
            onRemove={onRemoveElement}
            onResize={onResizeElement}
          />
        ))}
      </div>
    </section>
  );
}
