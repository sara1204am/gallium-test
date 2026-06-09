'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import { Chips } from 'primereact/chips';
import { ProgressBar } from 'primereact/progressbar';
import { dmsTagsSchema } from '@ga10/shared';
import { ApiError } from '@/lib/api/client';
import {
  confirmVersionUpload,
  initVersionUpload,
  listDocuments,
  updateDocument,
  type DmsListItem,
} from '@/lib/api/dms';

interface DmsEditDialogProps {
  doc: DmsListItem | null;
  onHide: () => void;
  onSaved: () => void;
}

const editSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(2000).optional(),
  categoryCt: z.string().max(100).optional(),
  tags: dmsTagsSchema,
});

type EditMetadata = z.infer<typeof editSchema>;

export function DmsEditDialog({ doc, onHide, onSaved }: DmsEditDialogProps) {
  const t = useTranslations('dashboardPages.dms');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    control,
    handleSubmit,
    register,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EditMetadata>({
    resolver: zodResolver(editSchema),
    defaultValues: { name: '', description: '', categoryCt: '', tags: [] },
  });

  // Prefill from the document whenever the dialog opens for a new target.
  useEffect(() => {
    if (doc) {
      reset({
        name: doc.name,
        description: doc.description ?? '',
        categoryCt: doc.category ?? '',
        tags: doc.tags ?? [],
      });
      setFile(null);
      setProgress(null);
      setError(null);
    }
  }, [doc, reset]);

  // Existing categories (from rows already in DB) for the Dropdown.
  const [categories, setCategories] = useState<string[]>([]);
  useEffect(() => {
    if (!doc) return;
    listDocuments({ limit: 100 })
      .then((r) => {
        const set = new Set<string>();
        for (const row of r.items) {
          if (row.category) set.add(row.category);
        }
        setCategories(Array.from(set).sort());
      })
      .catch(() => setCategories([]));
  }, [doc]);

  const onFile = useCallback((next: File | null) => setFile(next), []);

  function onInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    onFile(e.target.files?.[0] ?? null);
    e.target.value = '';
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    onFile(e.dataTransfer.files?.[0] ?? null);
  }
  function onDragOver(e: React.DragEvent) {
    e.preventDefault();
    setDragging(true);
  }

  const onSubmit = handleSubmit(async (data) => {
    if (!doc) return;
    setError(null);
    try {
      // 1) Metadata patch (always — cheap, idempotent).
      await updateDocument(doc.id, {
        name: data.name,
        description: data.description || null,
        categoryCt: data.categoryCt || null,
        tags: data.tags,
      });

      // 2) Optional new version: init → PUT (with progress) → confirm.
      if (file) {
        setProgress(5);
        const init = await initVersionUpload(doc.id, {
          fileName: file.name,
          fileMime: file.type || 'application/octet-stream',
          fileSize: file.size,
        });
        setProgress(15);
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable) {
              setProgress(Math.round(15 + (ev.loaded / ev.total) * 75));
            }
          };
          xhr.onload = () =>
            xhr.status >= 200 && xhr.status < 300
              ? resolve()
              : reject(new Error(`PUT ${xhr.status}`));
          xhr.onerror = () => reject(new Error(t('errors.versionFailed')));
          xhr.open('PUT', init.uploadUrl);
          for (const [k, v] of Object.entries(init.requiredHeaders)) xhr.setRequestHeader(k, v);
          xhr.send(file);
        });
        setProgress(95);
        await confirmVersionUpload(doc.id, init.versionId);
        setProgress(100);
      }

      onSaved();
      onHide();
    } catch (e) {
      const msg =
        e instanceof ApiError
          ? `${e.status} ${e.code}`
          : e instanceof Error
            ? e.message
            : t('errors.updateFailed');
      setError(msg);
      setProgress(null);
    }
  });

  const categoryOptions = useMemo(
    () => categories.map((c) => ({ label: c, value: c })),
    [categories],
  );

  if (!doc) return null;

  return (
    <AppDialog
      header={t('edit.dialogTitle')}
      visible
      onHide={onHide}
      modal
      style={{ width: '92vw', maxWidth: 640 }}
      closable={!isSubmitting}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4 pt-2">
        {/* Name */}
        <div className="flex flex-col gap-1">
          <label htmlFor="dms-edit-name" className="text-sm font-medium">
            {t('upload.field.name')} <span className="text-[var(--color-danger)]">*</span>
          </label>
          <InputText
            id="dms-edit-name"
            {...register('name')}
            className={errors.name ? 'p-invalid' : ''}
            disabled={isSubmitting}
          />
          {errors.name && <small className="text-[var(--color-danger)]">{errors.name.message}</small>}
        </div>

        {/* Description */}
        <div className="flex flex-col gap-1">
          <label htmlFor="dms-edit-desc" className="text-sm font-medium">
            {t('upload.field.description')}
          </label>
          <Controller
            control={control}
            name="description"
            render={({ field }) => (
              <InputTextarea
                id="dms-edit-desc"
                rows={2}
                autoResize
                value={field.value ?? ''}
                onChange={(e) => field.onChange(e.target.value)}
                disabled={isSubmitting}
              />
            )}
          />
        </div>

        {/* Category + Tags */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="dms-edit-cat" className="text-sm font-medium">
              {t('upload.field.category')}
            </label>
            <Controller
              control={control}
              name="categoryCt"
              render={({ field }) => (
                <Dropdown
                  inputId="dms-edit-cat"
                  value={field.value || null}
                  options={categoryOptions}
                  onChange={(e) => field.onChange(e.value ?? '')}
                  placeholder={t('upload.categoryPlaceholder')}
                  editable
                  showClear
                  className="w-full"
                  disabled={isSubmitting}
                />
              )}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="dms-edit-tags" className="text-sm font-medium">
              {t('upload.field.tags')}
            </label>
            <Controller
              control={control}
              name="tags"
              render={({ field }) => (
                <Chips
                  inputId="dms-edit-tags"
                  value={field.value}
                  onChange={(e) => field.onChange((e.value ?? []) as string[])}
                  placeholder={t('upload.tagsPlaceholder')}
                  separator=","
                  allowDuplicate={false}
                  max={20}
                  className="w-full"
                  disabled={isSubmitting}
                />
              )}
            />
            {errors.tags && <small className="text-[var(--color-danger)]">{errors.tags.message}</small>}
          </div>
        </div>

        {/* Optional file replacement → new version */}
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium">{t('edit.replaceFileLabel')}</label>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragLeave={() => setDragging(false)}
            className={[
              'flex flex-col items-center justify-center gap-2 rounded border-2 border-dashed p-5 text-center cursor-pointer transition-colors',
              dragging
                ? 'border-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_8%,transparent)]'
                : 'border-[var(--color-border)] hover:bg-[color-mix(in_srgb,var(--color-primary)_4%,transparent)]',
            ].join(' ')}
          >
            <i className="pi pi-cloud-upload text-2xl text-[var(--color-muted)]" aria-hidden="true" />
            {file ? (
              <>
                <span className="text-sm font-medium">{file.name}</span>
                <span className="text-xs text-[var(--color-muted)]">
                  {(file.size / (1024 * 1024)).toFixed(2)} MB · v{doc.version + 1}
                </span>
              </>
            ) : (
              <span className="text-xs text-[var(--color-muted)]">{t('edit.replaceHint')}</span>
            )}
            <input ref={fileInputRef} type="file" className="hidden" onChange={onInputChange} />
          </button>
        </div>

        {/* Progress + error */}
        {progress !== null && (
          <div>
            <ProgressBar value={progress} showValue style={{ height: 8 }} />
          </div>
        )}
        {error && (
          <p
            className="m-0 text-sm rounded border border-[var(--color-danger)] bg-[color-mix(in_srgb,var(--color-danger)_8%,transparent)] px-3 py-2 text-[var(--color-danger)]"
            role="alert"
          >
            {error}
          </p>
        )}

        {/* Footer */}
        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--color-border)]">
          <Button
            type="button"
            label={t('upload.cancel')}
            severity="secondary"
            outlined
            onClick={onHide}
            disabled={isSubmitting}
          />
          <Button
            type="submit"
            label={t('edit.submit')}
            icon="pi pi-check"
            loading={isSubmitting}
            disabled={isSubmitting}
          />
        </div>
      </form>
    </AppDialog>
  );
}
