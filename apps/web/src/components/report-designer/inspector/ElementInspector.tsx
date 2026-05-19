'use client';

// Report Designer — the per-element inspector shell.
//
// RD-1. Band-agnostic properties: position (x/y), size (w/h), band assignment.
// Element-specific properties + the data-binding panels are RD-2's — rendered
// through <ElementInspectorSlot>. When no element is selected, the shell shows
// the page-level configuration instead.

import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';
import type {
  Band,
  BandKind,
  ColumnMeta,
  PageOrientation,
  PageSize,
  ReportElement,
} from '@ga10/shared';
import type { SubreportOption } from '../binding';
import { ElementInspectorSlot } from '../element-slots';
import type { ElementAddress, ReportCanvasController } from '../useReportCanvas';

interface ElementInspectorProps {
  controller: ReportCanvasController;
  columnsBySource: Record<string, ColumnMeta[]>;
  /** Other reports embeddable as subreports (SD-5) — feeds the subreport picker. */
  availableReports?: SubreportOption[];
  /** The selected element's address, or null when nothing is selected. */
  selected: ElementAddress | null;
  /** Re-target selection when the element is reassigned to another band. */
  onReassign: (next: ElementAddress) => void;
}

const PAGE_SIZES: PageSize[] = ['A4', 'A3', 'A5', 'Letter', 'Legal'];

/**
 * The inspector panel. Renders the page config when nothing is selected, or
 * the element geometry + band assignment + RD-2's slot when an element is.
 */
export function ElementInspector({
  controller,
  columnsBySource,
  availableReports = [],
  selected,
  onReassign,
}: ElementInspectorProps) {
  const t = useTranslations('reportDesigner.inspector');
  const { canvas } = controller;

  const band: Band | undefined = selected
    ? canvas.bands.find((b) => b.kind === selected.bandKind)
    : undefined;
  const element: ReportElement | undefined = band?.elements.find(
    (e) => e.id === selected?.elementId,
  );

  return (
    <aside
      className="flex w-[260px] shrink-0 flex-col gap-4 overflow-y-auto border-s border-[var(--color-border)] p-3"
      aria-label={t('title')}
    >
      <p className="m-0 text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--color-muted)]">
        {t('title')}
      </p>

      {!selected || !element ? (
        <PageConfigPanel controller={controller} />
      ) : (
        <ElementPanels
          controller={controller}
          columnsBySource={columnsBySource}
          availableReports={availableReports}
          selected={selected}
          element={element}
          onReassign={onReassign}
        />
      )}
    </aside>
  );
}

function ElementPanels({
  controller,
  columnsBySource,
  availableReports,
  selected,
  element,
  onReassign,
}: {
  controller: ReportCanvasController;
  columnsBySource: Record<string, ColumnMeta[]>;
  availableReports: SubreportOption[];
  selected: ElementAddress;
  element: ReportElement;
  onReassign: (next: ElementAddress) => void;
}) {
  const t = useTranslations('reportDesigner.inspector');
  const tb = useTranslations('reportDesigner.bands');
  const { canvas } = controller;

  function patch(p: Partial<ReportElement>) {
    controller.updateElement(selected, p);
  }

  const bandOptions = canvas.bands.map((b) => ({
    label: tb(b.kind),
    value: b.kind,
  }));

  return (
    <>
      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-[12px] font-semibold">
          {t('positionSection')}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label={t('x')}
            value={element.x}
            onChange={(v) => patch({ x: v })}
          />
          <NumberField
            label={t('y')}
            value={element.y}
            onChange={(v) => patch({ y: v })}
          />
          <NumberField
            label={t('width')}
            value={element.w}
            min={8}
            onChange={(v) => patch({ w: v })}
          />
          <NumberField
            label={t('height')}
            value={element.h}
            min={8}
            onChange={(v) => patch({ h: v })}
          />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-[12px] font-semibold">{t('bandSection')}</h3>
        <label className="flex flex-col gap-1 text-[12px]">
          {t('bandAssignment')}
          <Dropdown
            value={selected.bandKind}
            options={bandOptions}
            onChange={(e) => {
              const target = e.value as BandKind;
              if (target === selected.bandKind) return;
              controller.moveElementToBand(selected, target);
              onReassign({ bandKind: target, elementId: selected.elementId });
            }}
          />
        </label>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-[12px] font-semibold">{t('elementSection')}</h3>
        <ElementInspectorSlot
          element={element}
          canvas={canvas}
          columnsBySource={columnsBySource}
          availableReports={availableReports}
          onChange={patch}
        />
      </section>
    </>
  );
}

function PageConfigPanel({
  controller,
}: {
  controller: ReportCanvasController;
}) {
  const t = useTranslations('reportDesigner.inspector');
  const td = useTranslations('reportDesigner.designer');
  const { canvas } = controller;
  return (
    <section className="flex flex-col gap-3">
      <p className="m-0 text-[12px] text-[var(--color-muted)]">
        {t('noSelection')}
      </p>
      <label className="flex flex-col gap-1 text-[12px]">
        {td('pageSize')}
        <Dropdown
          value={canvas.page.size}
          options={PAGE_SIZES.map((s) => ({ label: s, value: s }))}
          onChange={(e) =>
            controller.updatePage({ size: e.value as PageSize })
          }
        />
      </label>
      <label className="flex flex-col gap-1 text-[12px]">
        {td('orientation')}
        <Dropdown
          value={canvas.page.orientation}
          options={[
            { label: td('portrait'), value: 'portrait' },
            { label: td('landscape'), value: 'landscape' },
          ]}
          onChange={(e) =>
            controller.updatePage({
              orientation: e.value as PageOrientation,
            })
          }
        />
      </label>
    </section>
  );
}

function NumberField({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[11px] text-[var(--color-muted)]">
      {label}
      <InputNumber
        value={value}
        onValueChange={(e) => onChange(e.value ?? value)}
        min={min}
        showButtons={false}
        inputClassName="!w-full !py-1 !text-[12px]"
        aria-label={label}
      />
    </label>
  );
}
