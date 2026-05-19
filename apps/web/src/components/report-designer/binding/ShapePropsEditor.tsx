'use client';

// Report Designer — shape properties editor (RD-2).
//
// Edits a `ShapeElement`: the shape kind (rectangle / line / ellipse). Visual
// styling (fill, border) is handled by the shared `StyleEditor`.

import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';

import type { ShapeElement, ShapeKind } from '@ga10/shared';

/** Props for {@link ShapePropsEditor}. */
export interface ShapePropsEditorProps {
  /** The shape element being edited. */
  element: ShapeElement;
  /** Persist a partial change to the shape element. */
  onChange: (patch: Partial<ShapeElement>) => void;
}

const SHAPE_KINDS: readonly ShapeKind[] = [
  'rectangle',
  'line',
  'ellipse',
] as const;

export function ShapePropsEditor({
  element,
  onChange,
}: ShapePropsEditorProps): React.JSX.Element {
  const tShape = useTranslations('reportDesigner.shape');

  return (
    <label
      className="ga10-rd-shape-props-editor flex flex-col gap-1 text-xs font-medium text-gray-600"
      htmlFor="rd-shape-kind"
    >
      {tShape('shape_kind')}
      <Dropdown
        inputId="rd-shape-kind"
        value={element.shape}
        options={SHAPE_KINDS.map((k) => ({
          label: tShape(`kind_${k}`),
          value: k,
        }))}
        onChange={(e) => onChange({ shape: e.value as ShapeKind })}
        className="w-full text-sm"
      />
    </label>
  );
}
