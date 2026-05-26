'use client';

// Form Engine — Workbench inline upload dropzone (spec §5).
//
// The "Upload documents" toolbar toggle reveals THIS inline drag-and-drop zone
// (not a modal). Faithful port of the prototype `UploadZone`
// (tmp/form_engine/src/workbench.jsx): a warm `--fe-surface-2` card with a
// dashed border, a centered cloud icon tile, a "Drop documents here or click
// to browse" title, and the accepted-types hint underneath. Hover/drag flips
// the accent on the border + tile.
//
// Dropping or selecting a file calls `useUploadFile`, which POSTs to
// `/api/form-engine/files` — the handler streams the file to MinIO and creates
// the owning workbench-form (status `uploaded`) in one round-trip. The created
// form's id is handed back so the parent can select the new row and collapse
// the dropzone. AI analysis runs asynchronously (Phase 8b).

import { useRef, useState, type DragEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useUploadFile } from '../hooks/useFormEngine';

export interface UploadDropzoneProps {
  /** Called with the new workbench-form id once an upload succeeds. */
  onUploaded?: (formId: string) => void;
  /** Called with a human-readable message when an upload fails. */
  onError?: (message: string) => void;
}

export function UploadDropzone({ onUploaded, onError }: UploadDropzoneProps) {
  const t = useTranslations('formEngine.workbench');
  const upload = useUploadFile();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file || upload.isPending) return;
    upload.mutate(file, {
      onSuccess: (result) => onUploaded?.(result.workbenchForm.id),
      onError: (err) =>
        onError?.(err instanceof Error ? err.message : t('uploadError')),
    });
  }

  function handleDrop(e: DragEvent<HTMLButtonElement>) {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  }

  return (
    /*
     * Dropzone stays as a native `<button>` because it carries the full
     * dashed-card chrome (icon tile + stacked title + hint) and bridges
     * drag/drop pointer events plus a hidden `<input type="file">`. PR
     * `Button` forces a single flex row that breaks the prototype visual,
     * and intercepting the drag handlers via PR is not officially supported.
     * `aria-label` + `aria-busy` keep this accessible.
     */
    <button
      type="button"
      aria-label={t('dropzoneAria')}
      aria-busy={upload.isPending}
      disabled={upload.isPending}
      className={[
        'fe-wb-dropzone',
        dragging ? 'is-dragging' : '',
        upload.isPending ? 'is-uploading' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={() => !upload.isPending && inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <span className="fe-wb-dropzone-icon-tile" aria-hidden>
        <i
          className={
            upload.isPending ? 'pi pi-spinner pi-spin' : 'pi pi-cloud-upload'
          }
        />
      </span>
      <span className="fe-wb-dropzone-title">
        {upload.isPending ? t('uploading') : t('dropzoneTitle')}
      </span>
      <span className="fe-wb-dropzone-hint">{t('dropzoneHint')}</span>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.doc,.docx,.htm,.html,image/*,application/pdf"
        hidden
        onChange={(e) => {
          handleFiles(e.target.files);
          // Reset so selecting the same file twice re-fires `change`.
          e.target.value = '';
        }}
      />
    </button>
  );
}
