'use client';

// LibraryUploadDialog — the library file-upload UI (design §8.2 / §8.3).
//
// A PrimeReact `Dialog` wrapping a drag-and-drop zone, a multi-file queue
// (concurrency cap 5; each file becomes one library item), a shared batch
// metadata panel, and a per-file progress + scan-status row. Reuses the
// proven structure of `components/Ga10Upload/Ga10Upload.tsx`, retargeted to
// the library API via the `useLibraryUpload` hook.
//
// In `replaceItemId` mode the dialog runs single-file and binds to
// `POST /api/library/[id]/replace`, showing the "prior version archived"
// confirm copy. Built by LU-4 (Library Upload UI, Wave 1).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Chips } from 'primereact/chips';
import { Dialog } from 'primereact/dialog';
import { ProgressBar } from 'primereact/progressbar';
import { StorageQuotaBanner } from '@/components/StorageQuotaBanner';
import { useWebSocket } from '@/hooks/useWebSocket';
import { listOffices, type OfficeRow } from '@/lib/api/office';
import {
  type UploadError,
  type UploadFileEntry,
  type UploadFileState,
  useLibraryUpload,
} from '@/hooks/useLibraryUpload';

interface LibraryUploadDialogProps {
  visible: boolean;
  onHide: () => void;
  /** Called after the batch settles with at least one successful file. */
  onUploaded?: () => void;
  /**
   * Replace mode — when set, the dialog uploads a single file that replaces
   * the file on this library item. Otherwise it creates new items.
   */
  replaceItemId?: string;
  /** Display name of the file currently on the item (replace mode only). */
  currentFileName?: string;
}

/** Formats a byte count for display (no i18n — units are universal). */
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function LibraryUploadDialog({
  visible,
  onHide,
  onUploaded,
  replaceItemId,
  currentFileName,
}: LibraryUploadDialogProps) {
  const t = useTranslations('library.upload');
  const isReplace = Boolean(replaceItemId);

  const settledRef = useRef(false);
  const handleSettled = useCallback(() => {
    settledRef.current = true;
    onUploaded?.();
  }, [onUploaded]);

  const upload = useLibraryUpload({
    replaceItemId,
    onAllSettled: handleSettled,
  });

  const [dragging, setDragging] = useState(false);
  // Replace mode shows a confirm step before the upload starts.
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [offices, setOffices] = useState<OfficeRow[]>([]);
  useEffect(() => {
    listOffices({ limit: 200 }).then((r) => setOffices(r.rows)).catch(() => {});
  }, []);

  // Wire scan-result notifications: a `notification:new` frame whose `id`
  // matches a queued file's libraryId flips the row to clean/infected.
  const handleScanRef = useRef(upload.handleScanNotification);
  handleScanRef.current = upload.handleScanNotification;
  useWebSocket({
    onMessage: useCallback((event: string, payload: unknown) => {
      if (event !== 'notification:new') return;
      const p = payload as { id?: unknown; level?: unknown };
      if (typeof p.id !== 'string') return;
      const level =
        p.level === 'error' || p.level === 'success' || p.level === 'warning' || p.level === 'info'
          ? p.level
          : 'info';
      handleScanRef.current({ id: p.id, level });
    }, []),
  });

  // Reset the queue whenever the dialog re-opens.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `upload` is recreated each render; depending on it would loop. `upload.reset` is ref-stable and only runs on the visible→hidden transition.
  useEffect(() => {
    if (visible) {
      settledRef.current = false;
      setReplaceConfirmed(false);
    } else {
      upload.reset();
    }
  }, [visible]);

  const { entries, addFiles } = upload;
  const hasFiles = entries.length > 0;
  const queuedCount = entries.filter((e) => e.state === 'queued').length;
  const canUpload =
    queuedCount > 0 &&
    (!isReplace || replaceConfirmed) &&
    (isReplace || upload.metadata.categoryCt.trim() !== '');

  // ── Drag & drop ────────────────────────────────────────────────────────────
  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const files = Array.from(e.dataTransfer.files);
      if (files.length) addFiles(files);
    },
    [addFiles],
  );
  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  }, []);
  const onDragLeave = useCallback((e: React.DragEvent) => {
    // Ignore drag-leave bubbling from child elements.
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDragging(false);
  }, []);

  const openPicker = useCallback(() => inputRef.current?.click(), []);
  const onInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      if (files.length) addFiles(files);
      e.target.value = '';
    },
    [addFiles],
  );

  const footer = useMemo(
    () => (
      <div style={S.footer}>
        {!upload.allSettled && (
          <Button
            label={t('cancelButton')}
            text
            onClick={onHide}
            disabled={upload.isUploading}
          />
        )}
        <Button
          label={
            upload.allSettled
              ? t('closeButton')
              : isReplace
                ? t('replace.confirmButton')
                : queuedCount > 0
                  ? t('uploadButtonCount', { count: queuedCount })
                  : t('uploadButton')
          }
          onClick={upload.allSettled ? onHide : upload.startUpload}
          disabled={!upload.allSettled && (!canUpload || upload.isUploading)}
          loading={upload.isUploading}
        />
      </div>
    ),
    [t, onHide, upload.isUploading, upload.startUpload, isReplace, queuedCount, canUpload, upload.allSettled],
  );

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={isReplace ? t('replace.title') : t('dialogTitle')}
      footer={footer}
      modal
      draggable={false}
      resizable={false}
      style={{ width: '640px', maxWidth: '95vw' }}
      contentStyle={{ paddingBottom: 0 }}
    >
      <p style={S.subtitle}>{isReplace ? t('replace.confirmBody') : t('dialogSubtitle')}</p>

      {/* UPL-006: surface OPFS storage pressure (offline staging fills OPFS). */}
      <div style={{ marginBottom: 12 }}>
        <StorageQuotaBanner refreshKey={entries.length} />
      </div>

      {isReplace && currentFileName && (
        <div style={S.replaceCompare}>
          <span style={S.replaceLabel}>{t('replace.currentFileLabel')}</span>
          <span style={S.replaceValue}>{currentFileName}</span>
        </div>
      )}

      {/* ── Dropzone ──
          A drop region. Drag-and-drop is a pointer-only convenience;
          keyboard / assistive-tech users operate the real <Button> below, so
          the container carries no interactive role or click/key handler. The
          visible label text inside describes the region for screen readers. */}
      <div
        style={{ ...S.dropzone, ...(dragging ? S.dropzoneActive : {}) }}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
      >
        <span aria-hidden="true" style={S.dropIcon}>
          ↑
        </span>
        <span style={S.dropLabel}>{dragging ? t('dropzoneActive') : t('dropzoneLabel')}</span>
        <span style={S.dropHint}>{t('dropzoneHint')}</span>
        <Button
          type="button"
          label={hasFiles && !isReplace ? t('addMoreButton') : t('browseButton')}
          outlined
          size="small"
          onClick={(e) => {
            e.stopPropagation();
            openPicker();
          }}
        />
        <input
          ref={inputRef}
          type="file"
          multiple={!isReplace}
          style={S.hiddenInput}
          onChange={onInputChange}
          aria-hidden="true"
          tabIndex={-1}
        />
      </div>

      {!isReplace && (
        <p style={S.concurrencyHint}>
          {t('progressSummary', { done: upload.doneCount, total: entries.length })}
        </p>
      )}

      {/* ── Batch metadata (multi-file create mode only) ── */}
      {!isReplace && hasFiles && (
        <fieldset style={S.metaPanel}>
          <legend style={S.metaTitle}>{t('metadataTitle')}</legend>
          <div style={S.metaGrid}>
            <label style={S.field}>
              <span style={S.fieldLabel}>
                {t('categoryLabel')}
                <span style={S.requiredMark} aria-hidden="true"> *</span>
              </span>
              <input
                style={S.input}
                value={upload.metadata.categoryCt}
                onChange={(e) => upload.setMetadata({ categoryCt: e.target.value })}
                required
                aria-required="true"
              />
            </label>
            <label style={S.field}>
              <span style={S.fieldLabel}>{t('officeLabel')}</span>
              <select
                style={S.input}
                value={upload.metadata.officeId}
                onChange={(e) => upload.setMetadata({ officeId: e.target.value })}
              >
                <option value="">{t('officeAll')}</option>
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>{o.name ?? o.code}</option>
                ))}
              </select>
            </label>
          </div>
          <div style={{ marginTop: 8 }}>
            <label style={{ ...S.field, minWidth: '100%' }}>
              <span style={S.fieldLabel}>{t('tagsLabel')}</span>
              <Chips
                value={upload.metadata.tags}
                onChange={(e) => upload.setMetadata({ tags: e.value ?? [] })}
                pt={{
                  container: { className: 'lib-upload-chips', style: { ...S.input, display: 'flex', flexWrap: 'wrap', gap: 4, padding: '4px 8px', width: '100%' } },
                  input: { style: { border: 'none', outline: 'none', fontSize: 14, color: 'var(--color-fg)', background: 'transparent', padding: '3px 2px', flex: 1, minWidth: 80 } },
                }}
              />
            </label>
          </div>
        </fieldset>
      )}

      {/* ── File queue ── */}
      {hasFiles && (
        <ul style={S.list}>
          {entries.map((entry) => (
            <FileRow
              key={entry.id}
              entry={entry}
              isReplace={isReplace}
              onRename={upload.renameEntry}
              onRemove={upload.removeEntry}
              onRetry={upload.retryEntry}
            />
          ))}
        </ul>
      )}

      {upload.allSettled && <p style={S.allDone}>{t('allDone')}</p>}

      {/* ── Replace confirm checkbox ── */}
      {isReplace && hasFiles && (
        <label style={S.confirmRow}>
          <input
            type="checkbox"
            checked={replaceConfirmed}
            onChange={(e) => setReplaceConfirmed(e.target.checked)}
          />
          <span>{t('replace.confirmTitle')}</span>
        </label>
      )}
    </Dialog>
  );
}

// ─── Per-file row ─────────────────────────────────────────────────────────────

/** Maps an {@link UploadFileState} to its `library.upload.state.*` key. */
function stateKey(state: UploadFileState): string {
  switch (state) {
    case 'queued':
      return 'queued';
    case 'uploading':
      return 'uploading';
    case 'processing':
      return 'processing';
    case 'scanning':
      return 'scanning';
    case 'clean':
      return 'clean';
    case 'infected':
      return 'infected';
    case 'error':
      return 'error';
    case 'pending':
      return 'pending';
  }
}

interface FileRowProps {
  entry: UploadFileEntry;
  isReplace: boolean;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}

function FileRow({ entry, isReplace, onRename, onRemove, onRetry }: FileRowProps) {
  const t = useTranslations('library.upload');
  const editable = entry.state === 'queued' || entry.state === 'error';

  const errorText = (err: UploadError): string =>
    t(`error.${err.key}`, err.values ?? {});

  const stateText =
    entry.state === 'uploading' && entry.progress > 0
      ? t('state.uploadingPercent', { percent: entry.progress })
      : t(`state.${stateKey(entry.state)}`);

  const tone: React.CSSProperties =
    entry.state === 'clean'
      ? S.stateClean
      : entry.state === 'infected' || entry.state === 'error'
        ? S.stateError
        : S.stateNeutral;

  return (
    <li style={S.row}>
      <div style={S.rowTop}>
        {isReplace && <span style={S.replaceNewLabel}>{t('replace.newFileLabel')}</span>}
        {editable && !isReplace ? (
          <input
            style={S.nameInput}
            aria-label={t('fileNameLabel')}
            value={entry.name}
            onChange={(e) => onRename(entry.id, e.target.value)}
          />
        ) : (
          <span style={S.rowName} title={entry.file.name}>
            {entry.name}
          </span>
        )}
        <span style={S.rowSize}>{formatBytes(entry.file.size)}</span>
        <span style={{ ...S.stateBadge, ...tone }}>{stateText}</span>
        {entry.state === 'error' && (
          <Button
            text
            size="small"
            label={t('retryFile')}
            onClick={() => onRetry(entry.id)}
          />
        )}
        <button
          type="button"
          aria-label={t('removeFile')}
          style={S.removeBtn}
          onClick={() => onRemove(entry.id)}
        >
          ✕
        </button>
      </div>

      {(entry.state === 'uploading' || entry.state === 'processing') && (
        <ProgressBar
          value={entry.progress}
          showValue={false}
          style={{ height: 6, marginTop: 6 }}
        />
      )}
      {entry.state === 'scanning' && (
        <ProgressBar mode="indeterminate" style={{ height: 6, marginTop: 6 }} />
      )}
      {entry.error && (
        <p
          style={{
            ...S.rowError,
            ...(entry.state === 'infected' ? S.rowErrorInfected : {}),
          }}
        >
          {errorText(entry.error)}
        </p>
      )}
    </li>
  );
}

// ─── Styles (CSS custom properties for theme + dark-mode parity) ─────────────

const S = {
  subtitle: { margin: '0 0 16px', fontSize: 13, color: 'var(--color-muted)' },
  replaceCompare: {
    display: 'flex',
    gap: 8,
    alignItems: 'baseline',
    marginBottom: 12,
    fontSize: 13,
  },
  replaceLabel: { color: 'var(--color-muted)', fontWeight: 600 },
  replaceValue: { color: 'var(--color-fg)', wordBreak: 'break-all' },
  dropzone: {
    border: '2px dashed var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '24px 20px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    transition: 'border-color 0.15s, background 0.15s',
    background: 'transparent',
  },
  dropzoneActive: {
    borderColor: 'var(--color-primary)',
    background: 'color-mix(in srgb, var(--color-primary) 6%, transparent)',
  },
  dropIcon: { fontSize: 26, color: 'var(--color-muted)' },
  dropLabel: { fontSize: 14, fontWeight: 500, color: 'var(--color-fg)' },
  dropHint: { fontSize: 12, color: 'var(--color-muted)', textAlign: 'center' },
  hiddenInput: { display: 'none' },
  concurrencyHint: {
    margin: '10px 0 0',
    fontSize: 12,
    color: 'var(--color-muted)',
    textAlign: 'center',
  },
  metaPanel: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '12px 14px 14px',
    margin: '14px 0 0',
  },
  metaTitle: { fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', padding: '0 6px' },
  metaGrid: { display: 'flex', gap: 12, flexWrap: 'wrap' },
  field: { display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 150 },
  fieldLabel: { fontSize: 12, color: 'var(--color-muted)' },
  requiredMark: { color: 'var(--color-danger, #dc2626)', fontWeight: 600 },
  input: {
    padding: '7px 10px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    fontSize: 14,
    color: 'var(--color-fg)',
    background: 'var(--color-bg)',
  },
  list: { listStyle: 'none', margin: '14px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  row: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '10px 12px',
  },
  rowTop: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  replaceNewLabel: { fontSize: 11, fontWeight: 600, color: 'var(--color-muted)' },
  nameInput: {
    flex: 1,
    minWidth: 140,
    padding: '5px 8px',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    fontSize: 13,
    color: 'var(--color-fg)',
    background: 'var(--color-bg)',
  },
  rowName: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: 500,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  rowSize: { fontSize: 12, color: 'var(--color-muted)', flexShrink: 0 },
  stateBadge: {
    fontSize: 11,
    fontWeight: 500,
    padding: '2px 8px',
    borderRadius: 8,
    flexShrink: 0,
  },
  stateNeutral: { background: 'var(--color-border)', color: 'var(--color-fg)' },
  stateClean: { background: '#d1fae5', color: '#065f46' },
  stateError: { background: '#fee2e2', color: '#991b1b' },
  removeBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: 'var(--color-muted)',
    fontSize: 14,
    padding: '0 4px',
    flexShrink: 0,
  },
  rowError: { margin: '6px 0 0', fontSize: 12, color: 'var(--color-danger, #dc2626)' },
  rowErrorInfected: { fontWeight: 600 },
  allDone: {
    margin: '14px 0 0',
    fontSize: 13,
    fontWeight: 500,
    color: '#065f46',
    textAlign: 'center',
  },
  confirmRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 8,
    margin: '14px 0 0',
    fontSize: 13,
    color: 'var(--color-fg)',
  },
  footer: { display: 'flex', justifyContent: 'flex-end', gap: 10 },
} satisfies Record<string, React.CSSProperties>;
