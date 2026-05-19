'use client';

// Report Designer — image source editor (RD-2).
//
// Edits an `ImageElement`: a static upload (MinIO object key in `assetKey`) or
// a binding to an image-URL column, plus alt text and object-fit.
//
// The static-upload control delegates the actual MinIO upload to an optional
// injected `onUpload` callback. When `onUpload` is not supplied the editor
// falls back to a manual MinIO-key input, so static images stay usable.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { SelectButton } from 'primereact/selectbutton';

import type { DataBinding, ImageElement, Variable } from '@ga10/shared';

import type { InspectorDataSource } from '../elements/types';
import { BindingPicker } from './BindingPicker';

/** Which image source the element uses. */
type ImageSourceMode = 'static' | 'bound';

/** Props for {@link ImageSourceEditor}. */
export interface ImageSourceEditorProps {
  /** The image element being edited. */
  element: ImageElement;
  /** Persist a partial change to the image element. */
  onChange: (patch: Partial<ImageElement>) => void;
  /** Data sources available on the canvas. */
  dataSources: InspectorDataSource[];
  /** Canvas-level computed variables. */
  variables: Variable[];
  /**
   * Upload a file and resolve to its MinIO object key. Optional; when absent
   * the editor falls back to a manual key input.
   */
  onUpload?: (file: File) => Promise<string>;
}

const FITS: readonly NonNullable<ImageElement['fit']>[] = [
  'contain',
  'cover',
  'fill',
] as const;

export function ImageSourceEditor({
  element,
  onChange,
  dataSources,
  variables,
  onUpload,
}: ImageSourceEditorProps): React.JSX.Element {
  const tImage = useTranslations('reportDesigner.image');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const mode: ImageSourceMode = element.binding ? 'bound' : 'static';

  const modeOptions = [
    { label: tImage('source_static'), value: 'static' as const },
    { label: tImage('source_bound'), value: 'bound' as const },
  ];

  function handleModeChange(next: ImageSourceMode | null): void {
    if (!next || next === mode) return;
    if (next === 'static') {
      onChange({ binding: undefined });
    } else {
      // Switch to a bound image — start with a column binding skeleton.
      const firstDs = dataSources[0]?.id ?? '';
      onChange({
        assetKey: undefined,
        binding: { dataSourceId: firstDs, column: '' },
      });
    }
  }

  async function handleFile(file: File): Promise<void> {
    if (!onUpload) return;
    setUploading(true);
    setUploadError(null);
    try {
      const key = await onUpload(file);
      onChange({ assetKey: key });
    } catch {
      setUploadError(tImage('upload_failed'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="ga10-rd-image-source-editor flex flex-col gap-3">
      <SelectButton
        value={mode}
        options={modeOptions}
        onChange={(e) => handleModeChange(e.value as ImageSourceMode | null)}
        allowEmpty={false}
        className="text-xs"
        aria-label={tImage('source_mode')}
      />

      {mode === 'static' ? (
        <div className="flex flex-col gap-2">
          {onUpload ? (
            <label
              className="flex flex-col gap-1 text-xs font-medium text-gray-600"
              htmlFor="rd-image-upload"
            >
              {tImage('upload')}
              <input
                id="rd-image-upload"
                type="file"
                accept="image/*"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                }}
                className="text-sm"
              />
            </label>
          ) : (
            <label
              className="flex flex-col gap-1 text-xs font-medium text-gray-600"
              htmlFor="rd-image-key"
            >
              {tImage('asset_key')}
              <InputText
                id="rd-image-key"
                value={element.assetKey ?? ''}
                onChange={(e) =>
                  onChange({ assetKey: e.target.value || undefined })
                }
                placeholder={tImage('asset_key_placeholder')}
                className="w-full text-sm"
              />
            </label>
          )}
          {uploading ? (
            <p className="text-[11px] text-gray-400">
              {tImage('uploading')}
            </p>
          ) : null}
          {uploadError ? (
            <p className="text-[11px] text-red-600" role="alert">
              {uploadError}
            </p>
          ) : null}
          {element.assetKey ? (
            <p className="truncate font-mono text-[11px] text-gray-500">
              {element.assetKey}
            </p>
          ) : null}
        </div>
      ) : (
        <BindingPicker
          value={element.binding ?? null}
          onChange={(b: DataBinding | null) =>
            onChange({ binding: b ?? undefined })
          }
          dataSources={dataSources}
          variables={variables}
          idPrefix="rd-image-binding"
        />
      )}

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-image-fit"
      >
        {tImage('fit')}
        <Dropdown
          inputId="rd-image-fit"
          value={element.fit ?? 'contain'}
          options={FITS.map((f) => ({
            label: tImage(`fit_${f}`),
            value: f,
          }))}
          onChange={(e) =>
            onChange({ fit: e.value as ImageElement['fit'] })
          }
          className="w-full text-sm"
        />
      </label>

      <label
        className="flex flex-col gap-1 text-xs font-medium text-gray-600"
        htmlFor="rd-image-alt"
      >
        {tImage('alt_text')}
        <InputText
          id="rd-image-alt"
          value={element.alt ?? ''}
          onChange={(e) => onChange({ alt: e.target.value || undefined })}
          placeholder={tImage('alt_placeholder')}
          className="w-full text-sm"
        />
      </label>
    </div>
  );
}
