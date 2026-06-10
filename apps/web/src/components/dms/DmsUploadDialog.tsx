'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import { Chips } from 'primereact/chips';
import { ProgressBar } from 'primereact/progressbar';
import {
  DMS_ENTITY_KINDS,
  dmsUploadMetadataSchema,
  type DmsEntityKind,
  type DmsUploadMetadata,
} from '@ga10/shared';
import { ApiError } from '@/lib/api/client';
import { confirmUpload, initUpload, listDocuments } from '@/lib/api/dms';
import { listBeneficiaries } from '@/lib/api/beneficiary';
import { listOffices } from '@/lib/api/office';

interface DmsUploadDialogProps {
  visible: boolean;
  onHide: () => void;
  onUploaded: () => void;
  /** Pre-bind the upload to an entity (e.g. a beneficiary). */
  defaultEntityKind?: DmsEntityKind;
  defaultEntityId?: string;
  /** When true, the entity is fixed and the "attach to" picker is hidden. */
  lockEntity?: boolean;
}

interface EntityOption {
  label: string;
  value: string;
}

const CONFIRM_RETRY_DELAY_MS = 500;

async function confirmWithRetry(id: string) {
  try {
    return await confirmUpload(id);
  } catch (err) {
    const transient =
      err instanceof ApiError && (err.status >= 500 || err.code === 'upload_not_found');
    if (!transient) throw err;
    await new Promise((r) => setTimeout(r, CONFIRM_RETRY_DELAY_MS));
    return await confirmUpload(id);
  }
}

function basename(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(0, dot) : filename;
}

export function DmsUploadDialog({
  visible,
  onHide,
  onUploaded,
  defaultEntityKind,
  defaultEntityId,
  lockEntity = false,
}: DmsUploadDialogProps) {
  const t = useTranslations('dashboardPages.dms');
  const defaultEntity = { kind: defaultEntityKind ?? 'none', id: defaultEntityId };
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
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<DmsUploadMetadata>({
    resolver: zodResolver(dmsUploadMetadataSchema),
    defaultValues: {
      name: '',
      description: '',
      categoryCt: '',
      tags: [],
      entity: defaultEntity,
    },
  });

  // Reset form whenever the dialog opens/closes so a previous upload state
  // doesn't leak into the next session.
  useEffect(() => {
    if (visible) {
      reset({
        name: '',
        description: '',
        categoryCt: '',
        tags: [],
        entity: { kind: defaultEntityKind ?? 'none', id: defaultEntityId },
      });
      setFile(null);
      setProgress(null);
      setError(null);
    }
  }, [visible, reset, defaultEntityKind, defaultEntityId]);

  const entityKind = watch('entity.kind');

  // ── Existing categories (from rows already in DB) for the Dropdown ──
  const [categories, setCategories] = useState<string[]>([]);
  useEffect(() => {
    if (!visible) return;
    listDocuments({ limit: 100 })
      .then((r) => {
        const set = new Set<string>();
        for (const row of r.items) {
          if (row.category) set.add(row.category);
        }
        setCategories(Array.from(set).sort());
      })
      .catch(() => setCategories([]));
  }, [visible]);

  // ── Entity search-as-you-type ──
  const [entityQuery, setEntityQuery] = useState('');
  const [entityOptions, setEntityOptions] = useState<EntityOption[]>([]);
  useEffect(() => {
    if (entityKind === 'none') return;
    const q = entityQuery.trim();
    if (q.length < 2) {
      setEntityOptions([]);
      return;
    }
    const controller = new AbortController();
    if (entityKind === 'beneficiary') {
      listBeneficiaries({ search: q, limit: 10 })
        .then((r) =>
          setEntityOptions(
            r.rows.map((b) => ({
              label: [b.firstName, b.lastName].filter(Boolean).join(' ') || b.email || b.id,
              value: b.id,
            })),
          ),
        )
        .catch(() => setEntityOptions([]));
    } else if (entityKind === 'office') {
      listOffices({ search: q, limit: 10 })
        .then((r) =>
          setEntityOptions(
            r.rows.map((o) => ({
              label: o.name ? `${o.name} (${o.code})` : o.code,
              value: o.id,
            })),
          ),
        )
        .catch(() => setEntityOptions([]));
    }
    return () => controller.abort();
  }, [entityKind, entityQuery]);

  // ── File handling ──
  const onFile = useCallback(
    (next: File | null) => {
      setFile(next);
      if (next) {
        const currentName = (watch('name') ?? '').trim();
        if (!currentName) setValue('name', basename(next.name));
      }
    },
    [setValue, watch],
  );

  function onInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    onFile(f);
    e.target.value = '';
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0] ?? null;
    onFile(f);
  }

  function onDragOver(e: React.DragEvent) {
    e.preventDefault();
    setDragging(true);
  }

  // ── Submit ──
  const onSubmit = handleSubmit(async (data) => {
    if (!file) {
      setError(t('upload.errors.fileRequired'));
      return;
    }
    setError(null);
    setProgress(5);
    try {
      const entityModel =
        data.entity.kind !== 'none' && data.entity.id
          ? { model: data.entity.kind, modelId: data.entity.id }
          : {};
      const init = await initUpload({
        name: data.name,
        fileName: file.name,
        fileMime: file.type || 'application/octet-stream',
        fileSize: file.size,
        categoryCt: data.categoryCt || undefined,
        description: data.description || undefined,
        tags: data.tags,
        ...entityModel,
      });
      setProgress(15);

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.round(15 + (ev.loaded / ev.total) * 75);
            setProgress(pct);
          }
        };
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`PUT ${xhr.status}`));
        xhr.onerror = () => reject(new Error(t('errors.uploadFailed')));
        xhr.open('PUT', init.uploadUrl);
        for (const [k, v] of Object.entries(init.requiredHeaders)) xhr.setRequestHeader(k, v);
        xhr.send(file);
      });

      setProgress(95);
      await confirmWithRetry(init.id);
      setProgress(100);
      onUploaded();
      onHide();
    } catch (e) {
      const msg =
        e instanceof ApiError
          ? `${e.status} ${e.code}`
          : e instanceof Error
            ? e.message
            : 'Upload failed';
      setError(msg);
      setProgress(null);
    }
  });

  const categoryOptions = useMemo(
    () => categories.map((c) => ({ label: c, value: c })),
    [categories],
  );

  return (
    <AppDialog
      header={t('upload.dialogTitle')}
      visible={visible}
      onHide={onHide}
      modal
      style={{ width: '92vw', maxWidth: 640 }}
      closable={!isSubmitting}
      footer={
        <div className="flex justify-end gap-2">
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
            form="dms-upload-form"
            label={t('upload.submit')}
            icon="pi pi-upload"
            loading={isSubmitting}
            disabled={!file || isSubmitting}
          />
        </div>
      }
    >
      <form id="dms-upload-form" onSubmit={onSubmit} className="flex flex-col gap-4 pt-2">
        {/* Dropzone */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          onDrop={onDrop}
          onDragOver={onDragOver}
          onDragLeave={() => setDragging(false)}
          className={[
            'flex flex-col items-center justify-center gap-2 rounded border-2 border-dashed p-6 text-center cursor-pointer transition-colors',
            dragging
              ? 'border-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_8%,transparent)]'
              : 'border-[var(--color-border)] hover:bg-[color-mix(in_srgb,var(--color-primary)_4%,transparent)]',
          ].join(' ')}
        >
          <i className="pi pi-cloud-upload text-3xl text-[var(--color-muted)]" aria-hidden="true" />
          {file ? (
            <>
              <span className="text-sm font-medium">{file.name}</span>
              <span className="text-xs text-[var(--color-muted)]">
                {(file.size / (1024 * 1024)).toFixed(2)} MB
              </span>
            </>
          ) : (
            <>
              <span className="text-sm">{t('upload.dropHint')}</span>
              <span className="text-xs text-[var(--color-muted)]">{t('upload.dropSubhint')}</span>
            </>
          )}
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={onInputChange}
          />
        </button>

        {/* Name */}
        <div className="flex flex-col gap-1">
          <label htmlFor="dms-name" className="text-sm font-medium">
            {t('upload.field.name')} <span className="text-[var(--color-danger)]">*</span>
          </label>
          <InputText
            id="dms-name"
            {...register('name')}
            className={errors.name ? 'p-invalid' : ''}
            disabled={isSubmitting}
          />
          {errors.name && <small className="text-[var(--color-danger)]">{errors.name.message}</small>}
        </div>

        {/* Description */}
        <div className="flex flex-col gap-1">
          <label htmlFor="dms-desc" className="text-sm font-medium">
            {t('upload.field.description')}
          </label>
          <Controller
            control={control}
            name="description"
            render={({ field }) => (
              <InputTextarea
                id="dms-desc"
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
            <label htmlFor="dms-cat" className="text-sm font-medium">
              {t('upload.field.category')}
            </label>
            <Controller
              control={control}
              name="categoryCt"
              render={({ field }) => (
                <Dropdown
                  inputId="dms-cat"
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
            <label htmlFor="dms-tags" className="text-sm font-medium">
              {t('upload.field.tags')}
            </label>
            <Controller
              control={control}
              name="tags"
              render={({ field }) => (
                <Chips
                  inputId="dms-tags"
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

        {/* Entity selector — hidden when the host pins the binding (lockEntity). */}
        {!lockEntity && (
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium">{t('upload.field.entity')}</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <Controller
              control={control}
              name="entity.kind"
              render={({ field }) => (
                <Dropdown
                  value={field.value}
                  options={DMS_ENTITY_KINDS.map((k) => ({
                    label: t(`upload.field.entityKind.${k}` as 'upload.field.entityKind.none'),
                    value: k,
                  }))}
                  onChange={(e) => {
                    field.onChange(e.value as DmsEntityKind);
                    setValue('entity.id', undefined, { shouldDirty: true });
                    setEntityQuery('');
                  }}
                  className="sm:w-44"
                  disabled={isSubmitting}
                />
              )}
            />
            {entityKind !== 'none' && (
              <Controller
                control={control}
                name="entity.id"
                render={({ field }) => (
                  <Dropdown
                    value={field.value ?? null}
                    options={entityOptions}
                    onChange={(e) => field.onChange(e.value as string)}
                    placeholder={t('upload.entityPlaceholder')}
                    filter
                    filterPlaceholder={t('upload.entityFilterPlaceholder')}
                    onFilter={(e) => setEntityQuery(e.filter)}
                    emptyMessage={
                      entityQuery.trim().length < 2
                        ? t('upload.entityHint')
                        : t('upload.entityEmpty')
                    }
                    className="flex-1"
                    disabled={isSubmitting}
                  />
                )}
              />
            )}
          </div>
          {errors.entity?.id && (
            <small className="text-[var(--color-danger)]">{errors.entity.id.message}</small>
          )}
        </div>
        )}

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
      </form>
    </AppDialog>
  );
}
