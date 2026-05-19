'use client';

// Report Designer — label / text properties editor (RD-2).
//
// Edits a `LabelElement`: the text content (an i18n key OR literal text with
// `{{column}}` tokens) and the label/text alias on `type`.

import { useTranslations } from 'next-intl';
import { InputTextarea } from 'primereact/inputtextarea';

import type { LabelElement } from '@ga10/shared';

/** Props for {@link LabelPropsEditor}. */
export interface LabelPropsEditorProps {
  /** The label element being edited. */
  element: LabelElement;
  /** Persist a partial change to the label element. */
  onChange: (patch: Partial<LabelElement>) => void;
}

export function LabelPropsEditor({
  element,
  onChange,
}: LabelPropsEditorProps): React.JSX.Element {
  const tLabel = useTranslations('reportDesigner.label');

  return (
    <div className="ga10-rd-label-props-editor flex flex-col gap-2">
      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-label-text"
      >
        {tLabel('text')}
        <InputTextarea
          id="rd-label-text"
          value={element.text}
          onChange={(e) => onChange({ text: e.target.value })}
          rows={3}
          autoResize
          placeholder={tLabel('text_placeholder')}
          className="w-full text-sm"
        />
      </label>
      <p className="text-[11px] text-gray-400">{tLabel('text_hint')}</p>
    </div>
  );
}
