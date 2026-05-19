'use client';

// Report Designer — the element palette.
//
// RD-1. Lists the element catalog (REPORT_DESIGNER_DESIGN §5). Each entry is a
// @dnd-kit draggable; dropping it on a band creates a new element there. A
// click also adds the element to the currently-selected band as a keyboard /
// no-drag fallback.

import { useDraggable } from '@dnd-kit/core';
import { useTranslations } from 'next-intl';
import type { ReportElementType } from '@ga10/shared';

/** A palette entry: element type + PrimeIcons glyph + i18n label key. */
interface PaletteItem {
  type: ReportElementType;
  icon: string;
  labelKey: string;
}

/** The full element catalog surfaced by the palette. */
export const PALETTE_ITEMS: readonly PaletteItem[] = [
  { type: 'label', icon: 'pi-align-left', labelKey: 'label' },
  { type: 'field', icon: 'pi-tag', labelKey: 'field' },
  { type: 'table', icon: 'pi-table', labelKey: 'table' },
  { type: 'chart', icon: 'pi-chart-bar', labelKey: 'chart' },
  { type: 'kpi', icon: 'pi-bolt', labelKey: 'kpi' },
  { type: 'image', icon: 'pi-image', labelKey: 'image' },
  { type: 'shape', icon: 'pi-stop', labelKey: 'shape' },
  { type: 'subreport', icon: 'pi-file', labelKey: 'subreport' },
  { type: 'pageBreak', icon: 'pi-minus', labelKey: 'pageBreak' },
] as const;

/** The drag-data payload a palette item carries; bands read it on drop. */
export interface PaletteDragData {
  source: 'palette';
  elementType: ReportElementType;
}

interface ElementPaletteProps {
  /** Add the element type to the active band (click / keyboard fallback). */
  onAdd: (type: ReportElementType) => void;
}

/** The element palette panel. */
export function ElementPalette({ onAdd }: ElementPaletteProps) {
  const t = useTranslations('reportDesigner.palette');
  return (
    <aside
      className="flex w-[180px] shrink-0 flex-col gap-1 overflow-y-auto border-e border-[var(--color-border)] p-3"
      aria-label={t('title')}
    >
      <p className="m-0 mb-1 text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--color-muted)]">
        {t('title')}
      </p>
      <p className="m-0 mb-2 text-[11px] text-[var(--color-muted)]">
        {t('dragHint')}
      </p>
      {PALETTE_ITEMS.map((item) => (
        <PaletteButton
          key={item.type}
          item={item}
          label={t(item.labelKey)}
          onAdd={onAdd}
        />
      ))}
    </aside>
  );
}

function PaletteButton({
  item,
  label,
  onAdd,
}: {
  item: PaletteItem;
  label: string;
  onAdd: (type: ReportElementType) => void;
}) {
  const dragData: PaletteDragData = {
    source: 'palette',
    elementType: item.type,
  };
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette-${item.type}`,
    data: dragData,
  });
  return (
    <button
      ref={setNodeRef}
      type="button"
      data-testid={`palette-item-${item.type}`}
      onClick={() => onAdd(item.type)}
      {...listeners}
      {...attributes}
      className="flex cursor-grab items-center gap-2 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-start text-[13px]"
      style={{ opacity: isDragging ? 0.4 : 1 }}
    >
      <span className="flex h-5 w-5 items-center justify-center rounded bg-[var(--color-border)]">
        <i className={`pi ${item.icon} text-[11px]`} aria-hidden />
      </span>
      <span>{label}</span>
    </button>
  );
}
