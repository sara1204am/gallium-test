'use client';

import { useEffect, useRef, useState } from 'react';
import { useController } from 'react-hook-form';
import { FileUpload } from 'primereact/fileupload';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewImage } from './view-helpers';
import { getDownload, uploadFile } from '@/lib/api/dms';

interface DmsImageValue {
  dmsId?: string;
  url?: string;
  key?: string;
}

// Image field. By default it holds the raw File (legacy). When the field opts in
// with `ui.upload === 'dms'` (FE-1), the picked file is uploaded to the DMS
// (init→PUT→confirm via `uploadFile`) and the stored value is `{ dmsId, url }`.
//
// Uses `useController` (not `<Controller>`) so the field handle is stable at
// component scope — the async upload callback no longer captures a per-render
// render-prop closure. A `committedRef` + self-heal effect re-applies a
// successfully-uploaded value if RHF ever drops it back to null mid-flight,
// which previously orphaned the uploaded file (D-36 "BUG #7"). Clearing resets
// the committed value so the self-heal doesn't fight a deliberate clear.
function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const useDms = (field.ui as { upload?: string } | undefined)?.upload === 'dms';
  const categoryCt = (field.ui as { categoryCt?: string } | undefined)?.categoryCt ?? 'profile_photo';
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { field: rhf } = useController({ name: field.name, control, defaultValue: null });
  const committedRef = useRef<DmsImageValue | File | null>(null);

  // Self-heal: if we have a committed upload but RHF lost it, re-apply it.
  useEffect(() => {
    if (committedRef.current != null && rhf.value == null) {
      rhf.onChange(committedRef.current);
    }
  }, [rhf.value, rhf.onChange]);

  const value = rhf.value as DmsImageValue | File | null;
  const previewUrl =
    value && typeof value === 'object' && 'url' in value ? (value as DmsImageValue).url : undefined;

  const onSelect = async (files: FileList | File[] | null) => {
    const file = files?.[0] ?? null;
    if (!file) return;
    if (!useDms) {
      committedRef.current = file;
      rhf.onChange(file);
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const item = await uploadFile(file, { name: file.name, categoryCt });
      const dl = await getDownload(item.id).catch(() => null);
      const ref: DmsImageValue = { dmsId: item.id, url: dl?.url };
      committedRef.current = ref;
      rhf.onChange(ref);
    } catch {
      setError('upload_failed');
      committedRef.current = null;
      rhf.onChange(null);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {previewUrl && (
        // biome-ignore lint/performance/noImgElement: presigned DMS preview; next/image remote config out of scope
        <img src={previewUrl} alt="" className="h-20 w-20 rounded-md object-cover" />
      )}
      <FileUpload
        mode="basic"
        name={rhf.name}
        accept="image/*"
        auto={false}
        chooseLabel={uploading ? 'Uploading…' : (field.placeholder ?? 'Choose image')}
        customUpload
        onSelect={(e) => onSelect(e.files)}
        onClear={() => {
          committedRef.current = null;
          rhf.onChange(null);
        }}
        disabled={disabled || uploading}
        aria-invalid={invalid}
      />
      {error && <small style={{ color: 'var(--color-danger)' }}>{error}</small>}
    </div>
  );
}

function View({ value }: ViewComponentProps) {
  const url = value && typeof value === 'object' && 'url' in value ? (value as DmsImageValue).url : value;
  return <ViewImage value={url} />;
}

export const Ga10FormsImage: FieldDefinition = { component: Component, viewComponent: View };
