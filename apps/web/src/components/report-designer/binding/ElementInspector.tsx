'use client';

// Report Designer — element inspector dispatcher (RD-2).
//
// `<ElementInspector>` is the body RD-1 mounts inside its `<ElementInspectorSlot>`
// chrome. Given the selected `ReportElement`, it dispatches on the discriminant
// `type` to the matching per-element property + binding editor, then renders the
// shared `StyleEditor` for elements that support styling.
//
// RD-1's inspector shell (via `element-slots.tsx`) owns the panel chrome
// (header, geometry x/y/w/h controls, delete button) and mounts this component,
// passing `onChange` (persists the patch into the canvas element) and the
// canvas `dataSources` / `variables`. `availableReports` / `onUploadImage` are
// optional designer-supplied wirings (gallery list + asset upload).

import { useTranslations } from 'next-intl';

import type { ReportElement, Variable } from '@ga10/shared';

import type { InspectorDataSource } from '../elements/types';
import { StyleEditor } from './StyleEditor';
import { LabelPropsEditor } from './LabelPropsEditor';
import { FieldPropsEditor } from './FieldPropsEditor';
import { TableColumnsEditor } from './TableColumnsEditor';
import { ChartConfigEditor } from './ChartConfigEditor';
import { KpiPropsEditor } from './KpiPropsEditor';
import { ImageSourceEditor } from './ImageSourceEditor';
import { ShapePropsEditor } from './ShapePropsEditor';
import {
  SubreportPropsEditor,
  type SubreportOption,
} from './SubreportPropsEditor';

/** Props for {@link ElementInspector}. */
export interface ElementInspectorProps {
  /** The element currently selected on the canvas. */
  element: ReportElement;
  /**
   * Persist a partial change back to the canvas element. The patch is typed to
   * the concrete element variant by each sub-editor.
   */
  onChange: (patch: Partial<ReportElement>) => void;
  /** Data sources available for binding (id + column metadata). */
  dataSources: InspectorDataSource[];
  /** Canvas-level computed variables available for binding. */
  variables: Variable[];
  /** Reports embeddable as subreports — supplied by RD-1's gallery query. */
  availableReports?: SubreportOption[];
  /** Static-image upload transport — supplied by RD-1 (RD-3 endpoint). */
  onUploadImage?: (file: File) => Promise<string>;
}

/**
 * Render the property + binding editor for the selected element. The `switch`
 * is exhaustive over the `ReportElement` discriminated union.
 */
export function ElementInspector({
  element,
  onChange,
  dataSources,
  variables,
  availableReports = [],
  onUploadImage,
}: ElementInspectorProps): React.JSX.Element {
  const t = useTranslations('reportDesigner.inspector');

  return (
    <div className="ga10-rd-element-inspector flex flex-col gap-4">
      <header className="flex items-center gap-2">
        <span className="text-sm font-semibold text-gray-800">
          {t(`element_${element.type}`)}
        </span>
        <span className="font-mono text-[10px] text-gray-400">
          {element.id.slice(0, 8)}
        </span>
      </header>

      <section className="flex flex-col gap-3">
        {renderTypeEditor({
          element,
          onChange,
          dataSources,
          variables,
          availableReports,
          onUploadImage,
        })}
      </section>

      {supportsStyle(element.type) ? (
        <section className="border-t border-gray-200 pt-3">
          <StyleEditor
            value={element.style}
            onChange={(style) => onChange({ style })}
            showTextAlign={supportsTextAlign(element.type)}
          />
        </section>
      ) : null}
    </div>
  );
}

/** Page breaks carry no styling use; everything else can be styled. */
function supportsStyle(type: ReportElement['type']): boolean {
  return type !== 'pageBreak';
}

/** Only text-bearing elements expose the `textAlign` control. */
function supportsTextAlign(type: ReportElement['type']): boolean {
  return type === 'label' || type === 'text' || type === 'field';
}

/** Dispatch to the per-type property editor. */
function renderTypeEditor({
  element,
  onChange,
  dataSources,
  variables,
  availableReports,
  onUploadImage,
}: Required<
  Omit<ElementInspectorProps, 'onUploadImage'>
> & {
  onUploadImage?: (file: File) => Promise<string>;
}): React.JSX.Element | null {
  switch (element.type) {
    case 'label':
    case 'text':
      return <LabelPropsEditor element={element} onChange={onChange} />;
    case 'field':
      return (
        <FieldPropsEditor
          element={element}
          onChange={onChange}
          dataSources={dataSources}
          variables={variables}
        />
      );
    case 'table':
      return (
        <TableColumnsEditor
          element={element}
          onChange={onChange}
          dataSources={dataSources}
        />
      );
    case 'chart':
      return (
        <ChartConfigEditor
          element={element}
          onChange={onChange}
          dataSources={dataSources}
        />
      );
    case 'kpi':
      return (
        <KpiPropsEditor
          element={element}
          onChange={onChange}
          dataSources={dataSources}
          variables={variables}
        />
      );
    case 'image':
      return (
        <ImageSourceEditor
          element={element}
          onChange={onChange}
          dataSources={dataSources}
          variables={variables}
          onUpload={onUploadImage}
        />
      );
    case 'shape':
      return <ShapePropsEditor element={element} onChange={onChange} />;
    case 'subreport':
      return (
        <SubreportPropsEditor
          element={element}
          onChange={onChange}
          availableReports={availableReports}
        />
      );
    case 'pageBreak':
      // A page break has no editable properties.
      return null;
    default: {
      // Exhaustiveness guard — a new ReportElement variant must be handled.
      const _never: never = element;
      return _never;
    }
  }
}
