'use client';

// Form Engine — source-document upload.
//
// Drag-and-drop / file-picker for the source documents that seed a workbench
// form (PDF, DOCX, image, HTML). Ports Casper `fe-upload.js` drop handling;
// the file streams to MinIO via `POST /api/form-engine/files` (FE-2), then the
// AI ingest worker job is triggered separately by `AnalyzeTrigger`.
//
// This component owns ONLY selection + upload. The post-upload AI analyze step
// is a distinct surface so the user can review files before spending tokens.

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useUploadSourceFile } from '../hooks/useFormEngine';

/** Extensions the document-ingest pipeline accepts (PLAN §8 preprocessing). */
const ACCEPTED = ['.pdf', '.docx', '.doc', '.png', '.jpg', '.jpeg', '.html'];
const ACCEPT_ATTR = ACCEPTED.join(',');

interface SourceFileUploadProps {
  /** Component to attach uploaded forms to (singleton-project authoring). */
  componentId?: string;
  serviceId?: string;
  /** Called with the new workbench-form id after each successful upload. */
  onUploaded?: (formId: string) => void;
}

interface QueuedFile {
  id: string;
  file: File;
  status: 'queued' | 'uploading' | 'done' | 'error';
  error?: string;
  /** Workbench-form id once uploaded. */
  formId?: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

function fileIcon(file: File): string {
  const n = file.name.toLowerCase();
  if (file.type.includes('pdf') || n.endsWith('.pdf')) return 'pi-file-pdf';
  if (file.type.includes('image') || /\.(png|jpe?g)$/.test(n))
    return 'pi-image';
  if (n.endsWith('.html')) return 'pi-code';
  return 'pi-file-word';
}

function isAccepted(file: File): boolean {
  const n = file.name.toLowerCase();
  return ACCEPTED.some((ext) => n.endsWith(ext));
}

export function SourceFileUpload({
  componentId,
  serviceId,
  onUploaded,
}: SourceFileUploadProps) {
  const t = useTranslations('formEngine.upload');
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const upload = useUploadSourceFile();

  const addFiles = useCallback((fileList: FileList | File[]) => {
    const next: QueuedFile[] = [];
    for (const file of Array.from(fileList)) {
      next.push({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        status: isAccepted(file) ? 'queued' : 'error',
        error: isAccepted(file) ? undefined : 'unsupportedType',
      });
    }
    setQueue((q) => [...q, ...next]);
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
    },
    [addFiles],
  );

  function removeFile(id: string) {
    setQueue((q) => q.filter((f) => f.id !== id));
  }

  async function uploadAll() {
    const pending = queue.filter((f) => f.status === 'queued');
    for (const item of pending) {
      setQueue((q) =>
        q.map((f) => (f.id === item.id ? { ...f, status: 'uploading' } : f)),
      );
      try {
        const result = await upload.mutateAsync({
          file: item.file,
          componentId,
          serviceId,
        });
        setQueue((q) =>
          q.map((f) =>
            f.id === item.id
              ? { ...f, status: 'done', formId: result.formId }
              : f,
          ),
        );
        onUploaded?.(result.formId);
      } catch (err) {
        setQueue((q) =>
          q.map((f) =>
            f.id === item.id
              ? {
                  ...f,
                  status: 'error',
                  error: (err as Error).message || 'uploadFailed',
                }
              : f,
          ),
        );
      }
    }
  }

  const hasQueued = queue.some((f) => f.status === 'queued');
  const busy = queue.some((f) => f.status === 'uploading');

  return (
    <section data-testid="fe-source-upload" style={styles.wrap}>
      {/* biome-ignore lint/a11y/useSemanticElements: a native <button> cannot be a
          drag-and-drop target nor wrap this much content; role="button" + tabIndex
          + onKeyDown is the correct accessible pattern for a dropzone. */}
      <div
        role="button"
        tabIndex={0}
        data-testid="fe-dropzone"
        data-dragover={dragOver}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        style={{
          ...styles.dropzone,
          borderColor: dragOver
            ? 'var(--color-primary)'
            : 'var(--color-border)',
          background: dragOver
            ? 'color-mix(in srgb, var(--color-primary) 6%, transparent)'
            : 'var(--color-bg)',
        }}
      >
        <i
          className="pi pi-cloud-upload"
          style={{ fontSize: 26, color: 'var(--color-primary)' }}
        />
        <p style={styles.dropTitle}>{t('dropTitle')}</p>
        <p style={styles.dropHint}>{t('dropHint')}</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT_ATTR}
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
          style={{ display: 'none' }}
          aria-label={t('dropTitle')}
        />
      </div>

      {queue.length > 0 && (
        <>
          <ul style={styles.fileList}>
            {queue.map((item) => (
              <li key={item.id} style={styles.fileRow}>
                <i className={`pi ${fileIcon(item.file)}`} aria-hidden />
                <span style={styles.fileName}>{item.file.name}</span>
                <span style={styles.fileSize}>
                  {formatSize(item.file.size)}
                </span>
                <span
                  data-testid="fe-upload-status"
                  data-status={item.status}
                  style={{
                    ...styles.fileStatus,
                    color:
                      item.status === 'error'
                        ? 'var(--color-danger, #dc2626)'
                        : item.status === 'done'
                          ? 'var(--color-success, #16a34a)'
                          : 'var(--color-muted)',
                  }}
                >
                  {item.status === 'error' && item.error === 'unsupportedType'
                    ? t('unsupportedType')
                    : t(`fileStatus.${item.status}`)}
                </span>
                {item.status !== 'uploading' && (
                  <button
                    type="button"
                    onClick={() => removeFile(item.id)}
                    aria-label={t('removeFile', { name: item.file.name })}
                    style={styles.removeBtn}
                  >
                    <i className="pi pi-times" />
                  </button>
                )}
              </li>
            ))}
          </ul>

          <div style={styles.actions}>
            <button
              type="button"
              onClick={() => setQueue([])}
              disabled={busy}
              style={styles.secondary}
            >
              {t('clearAll')}
            </button>
            <button
              type="button"
              onClick={() => void uploadAll()}
              disabled={!hasQueued || busy}
              style={styles.primary}
            >
              {busy ? t('uploading') : t('uploadAll')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 12 },
  dropzone: {
    border: '2px dashed',
    borderRadius: 'var(--radius)',
    padding: '28px 16px',
    textAlign: 'center',
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4,
  },
  dropTitle: { margin: '6px 0 0', fontSize: 14, fontWeight: 600 },
  dropHint: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  fileList: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  fileRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '6px 10px',
    fontSize: 13,
  },
  fileName: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  fileSize: { fontSize: 12, color: 'var(--color-muted)' },
  fileStatus: { fontSize: 11, fontWeight: 600 },
  removeBtn: {
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    color: 'var(--color-muted)',
    fontSize: 12,
  },
  actions: { display: 'flex', gap: 8, justifyContent: 'flex-end' },
  primary: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
  },
  secondary: {
    background: 'transparent',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 13,
    cursor: 'pointer',
  },
};
