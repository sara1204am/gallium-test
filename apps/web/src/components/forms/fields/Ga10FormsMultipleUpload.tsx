'use client';

import { useEffect, useRef, useState } from 'react';
import { useController } from 'react-hook-form';
import { FileUpload, type FileUploadSelectEvent } from 'primereact/fileupload';
import { Button } from 'primereact/button';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { getDownload, uploadFile } from '@/lib/api/dms';

interface DmsRef {
  dmsId?: string;
  url?: string;
  name?: string;
}
interface UploadUi {
  categoryCt?: string;
  maxFiles?: number;
}

// Multiple-upload field (zn45 `multiple-upload`). Uploads each picked file to the
// DMS pipeline and stores an ARRAY of `{ dmsId, url, name }` refs. Mirrors the
// robust value-commit of `Ga10FormsImage` (useController + self-heal) so async
// uploads aren't dropped.
function Component({ field, control, disabled }: FieldComponentProps) {
  const ui = (field.ui ?? {}) as UploadUi;
  const categoryCt = ui.categoryCt ?? 'attachment';
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { field: rhf } = useController({ name: field.name, control, defaultValue: [] });
  const committedRef = useRef<DmsRef[]>([]);

  const value = (rhf.value as DmsRef[] | null) ?? [];

  // Self-heal: re-apply committed uploads if RHF dropped the array.
  useEffect(() => {
    if (committedRef.current.length > 0 && (rhf.value == null || (rhf.value as DmsRef[]).length === 0)) {
      rhf.onChange(committedRef.current);
    }
  }, [rhf.value, rhf.onChange]);

  const onSelect = async (e: FileUploadSelectEvent) => {
    const files = Array.from(e.files ?? []);
    if (files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded: DmsRef[] = [];
      for (const file of files) {
        const item = await uploadFile(file, { name: file.name, categoryCt });
        const dl = await getDownload(item.id).catch(() => null);
        uploaded.push({ dmsId: item.id, url: dl?.url, name: file.name });
      }
      const next = [...committedRef.current, ...uploaded];
      committedRef.current = next;
      rhf.onChange(next);
    } catch {
      setError('upload_failed');
    } finally {
      setUploading(false);
    }
  };

  const removeAt = (i: number) => {
    const next = value.filter((_, idx) => idx !== i);
    committedRef.current = next;
    rhf.onChange(next);
  };

  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <ul className="flex flex-col gap-1" id={`form-${field.name}-list`}>
          {value.map((f, i) => (
            <li key={f.dmsId ?? `${f.name}-${i}`} className="flex items-center gap-2 text-sm">
              <span className="truncate">{f.name ?? f.url ?? f.dmsId}</span>
              <Button
                type="button"
                text
                size="small"
                icon="pi pi-times"
                onClick={() => removeAt(i)}
                disabled={disabled}
                aria-label="remove"
              />
            </li>
          ))}
        </ul>
      )}
      <FileUpload
        mode="basic"
        name={rhf.name}
        multiple
        auto={false}
        customUpload
        chooseLabel={uploading ? 'Uploading…' : (field.placeholder ?? 'Choose files')}
        onSelect={onSelect}
        disabled={disabled || uploading || (ui.maxFiles != null && value.length >= ui.maxFiles)}
      />
      {error && <small style={{ color: 'var(--color-danger)' }}>{error}</small>}
    </div>
  );
}

function View({ value }: ViewComponentProps) {
  const arr = Array.isArray(value) ? (value as DmsRef[]) : [];
  if (arr.length === 0) return <span className="form-view-file">—</span>;
  return (
    <ul className="form-view-file-list">
      {arr.map((f, i) => (
        <li key={f.dmsId ?? `${f.name}-${i}`}>
          {f.url ? (
            <a href={f.url}>{f.name ?? f.url}</a>
          ) : (
            (f.name ?? f.dmsId ?? 'file')
          )}
        </li>
      ))}
    </ul>
  );
}

export const Ga10FormsMultipleUpload: FieldDefinition = { component: Component, viewComponent: View };
