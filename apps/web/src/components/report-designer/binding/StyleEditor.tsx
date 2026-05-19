'use client';

// Report Designer — element style editor (RD-2).
//
// Edits the typed `ElementStyle` subset shared by every element. Deliberately
// small — font, colours, alignment, border, padding — never arbitrary CSS
// (REPORT_DESIGNER_DESIGN §2). Used inside the per-element property panels.

import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';

import type { ElementStyle, TextAlign } from '@ga10/shared';

/** Props for {@link StyleEditor}. */
export interface StyleEditorProps {
  /** The current style (may be `undefined` — treated as empty). */
  value: ElementStyle | undefined;
  /** Persist a changed style. */
  onChange: (style: ElementStyle) => void;
  /** Hide the `textAlign` control for elements with no text. */
  showTextAlign?: boolean;
  /** Optional id prefix. */
  idPrefix?: string;
}

const TEXT_ALIGNS: readonly TextAlign[] = [
  'left',
  'center',
  'right',
  'justify',
] as const;

export function StyleEditor({
  value,
  onChange,
  showTextAlign = true,
  idPrefix = 'rd-style',
}: StyleEditorProps): React.JSX.Element {
  const tStyle = useTranslations('reportDesigner.style');
  const style: ElementStyle = value ?? {};

  function patch(p: Partial<ElementStyle>): void {
    onChange({ ...style, ...p });
  }

  return (
    <div className="ga10-rd-style-editor flex flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
        {tStyle('section_title')}
      </p>

      <div className="grid grid-cols-2 gap-2">
        <label
          className="flex flex-col gap-1 text-xs font-medium text-gray-600"
          htmlFor={`${idPrefix}-fontsize`}
        >
          {tStyle('font_size')}
          <InputNumber
            inputId={`${idPrefix}-fontsize`}
            value={style.fontSize ?? null}
            onValueChange={(e) =>
              patch({ fontSize: e.value ?? undefined })
            }
            min={6}
            max={96}
            suffix=" px"
            className="text-sm"
          />
        </label>

        <label
          className="flex flex-col gap-1 text-xs font-medium text-gray-600"
          htmlFor={`${idPrefix}-weight`}
        >
          {tStyle('font_weight')}
          <Dropdown
            inputId={`${idPrefix}-weight`}
            value={style.fontWeight ?? 'normal'}
            options={[
              { label: tStyle('weight_normal'), value: 'normal' },
              { label: tStyle('weight_bold'), value: 'bold' },
            ]}
            onChange={(e) =>
              patch({ fontWeight: e.value as 'normal' | 'bold' })
            }
            className="text-sm"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label
          className="flex flex-col gap-1 text-xs font-medium text-gray-600"
          htmlFor={`${idPrefix}-color`}
        >
          {tStyle('text_color')}
          <input
            id={`${idPrefix}-color`}
            type="color"
            value={style.color ?? '#000000'}
            onChange={(e) => patch({ color: e.target.value })}
            className="h-8 w-full cursor-pointer rounded border border-gray-300"
          />
        </label>
        <label
          className="flex flex-col gap-1 text-xs font-medium text-gray-600"
          htmlFor={`${idPrefix}-bg`}
        >
          {tStyle('background_color')}
          <input
            id={`${idPrefix}-bg`}
            type="color"
            value={style.backgroundColor ?? '#ffffff'}
            onChange={(e) => patch({ backgroundColor: e.target.value })}
            className="h-8 w-full cursor-pointer rounded border border-gray-300"
          />
        </label>
      </div>

      {showTextAlign ? (
        <label
          className="flex flex-col gap-1 text-xs font-medium text-gray-600"
          htmlFor={`${idPrefix}-align`}
        >
          {tStyle('text_align')}
          <Dropdown
            inputId={`${idPrefix}-align`}
            value={style.textAlign ?? 'left'}
            options={TEXT_ALIGNS.map((a) => ({
              label: tStyle(`align_${a}`),
              value: a,
            }))}
            onChange={(e) => patch({ textAlign: e.value as TextAlign })}
            className="text-sm"
          />
        </label>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <label
          className="flex flex-col gap-1 text-xs font-medium text-gray-600"
          htmlFor={`${idPrefix}-border`}
        >
          {tStyle('border_width')}
          <InputNumber
            inputId={`${idPrefix}-border`}
            value={style.borderWidth ?? null}
            onValueChange={(e) =>
              patch({ borderWidth: e.value ?? undefined })
            }
            min={0}
            max={20}
            suffix=" px"
            className="text-sm"
          />
        </label>
        <label
          className="flex flex-col gap-1 text-xs font-medium text-gray-600"
          htmlFor={`${idPrefix}-padding`}
        >
          {tStyle('padding')}
          <InputNumber
            inputId={`${idPrefix}-padding`}
            value={style.padding ?? null}
            onValueChange={(e) => patch({ padding: e.value ?? undefined })}
            min={0}
            max={64}
            suffix=" px"
            className="text-sm"
          />
        </label>
      </div>
    </div>
  );
}
