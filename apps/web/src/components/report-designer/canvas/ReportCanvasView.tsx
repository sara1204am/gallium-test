'use client';

// Report Designer — the banded canvas view.
//
// RD-1. Renders the ordered `Band[]` stacked as a page. Each band is a
// @dnd-kit droppable; the surrounding DndContext is owned by DesignerWorkspace
// so the palette draggables and the canvas droppables share one context.
// Element select / resize / band-height edits bubble up to the controller.

import { useTranslations } from 'next-intl';
import type { BandKind, ColumnMeta } from '@ga10/shared';
import type { DataSourceMeta } from '@/lib/api/report-designer';
import { CanvasBand } from '../bands';
import type { ReportCanvasController } from '../useReportCanvas';

interface ReportCanvasViewProps {
  controller: ReportCanvasController;
  columnsBySource: Record<string, ColumnMeta[]>;
  dataSources: DataSourceMeta[];
  selectedElementId: string | null;
  onSelectElement: (
    addr: { bandKind: BandKind; elementId: string } | null,
  ) => void;
}

/** Page widths in CSS px at 96dpi for the supported sizes (portrait). */
const PAGE_WIDTH: Record<string, number> = {
  A3: 1123,
  A4: 794,
  A5: 559,
  Letter: 816,
  Legal: 816,
};

/** ISO paper aspect ratio — long side / short side. */
const PAGE_ASPECT = Math.SQRT2;

/**
 * The banded canvas — a stack of {@link CanvasBand}s sized to the page width.
 * Drag-and-drop wiring lives in DesignerWorkspace's DndContext.
 */
export function ReportCanvasView({
  controller,
  columnsBySource,
  dataSources,
  selectedElementId,
  onSelectElement,
}: ReportCanvasViewProps) {
  const t = useTranslations('reportDesigner.canvas');
  const { canvas } = controller;

  const pageWidth = PAGE_WIDTH[canvas.page.size] ?? 794;
  const width =
    canvas.page.orientation === 'landscape'
      ? Math.round(pageWidth * PAGE_ASPECT)
      : pageWidth;

  return (
    <section
      className="flex-1 overflow-auto bg-[#eef2f6] p-6"
      data-testid="report-canvas"
      aria-label={t('title')}
    >
      <div className="mx-auto bg-[var(--color-bg)] shadow-sm" style={{ width }}>
        {canvas.bands.map((band) => (
          <CanvasBand
            key={band.kind}
            band={band}
            canvas={canvas}
            columnsBySource={columnsBySource}
            dataSources={dataSources}
            selectedElementId={selectedElementId}
            onSelectElement={(elementId) =>
              onSelectElement(
                elementId ? { bandKind: band.kind, elementId } : null,
              )
            }
            onRemoveElement={(elementId) => {
              controller.removeElement({ bandKind: band.kind, elementId });
              if (elementId === selectedElementId) onSelectElement(null);
            }}
            onResizeElement={(elementId, w, h) =>
              controller.updateElement(
                { bandKind: band.kind, elementId },
                { w, h },
              )
            }
            onHeightChange={(height) =>
              controller.setBandHeight(band.kind, height)
            }
            onRepeatsOverChange={(dsId) =>
              controller.setBandRepeatsOver(band.kind, dsId)
            }
          />
        ))}
      </div>
    </section>
  );
}
