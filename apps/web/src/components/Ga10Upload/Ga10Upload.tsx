'use client';

import { useCallback, useRef, useState } from 'react';
import { initUpload, confirmUpload } from '@/lib/api/dms';
import { ApiError } from '@/lib/api/client';

export interface UploadMeta {
  name?: string;
  categoryCt?: string;
  description?: string;
  tags?: string[];
  model?: string;
  modelId?: string;
}

interface FileEntry {
  id: string;
  file: File;
  status: 'queued' | 'uploading' | 'done' | 'error';
  progress: number;
  error: string | null;
  scanStatus: 'CLEAN' | 'INFECTED' | null;
}

interface Props {
  meta?: UploadMeta;
  onDone?: () => void;
}

const MAX_CONCURRENT = 5;
const MAX_BYTES = 100 * 1024 * 1024;
const CONFIRM_RETRY_DELAY_MS = 500;

// MinIO sometimes lags by a few hundred ms before HEAD on the object returns
// 200, so the first confirm attempt occasionally races and fails with
// `upload_not_found`. One retry after 500 ms is enough in practice.
async function confirmUploadWithRetry(id: string) {
  try {
    return await confirmUpload(id);
  } catch (err) {
    const transient =
      err instanceof ApiError &&
      (err.status >= 500 || err.code === 'upload_not_found');
    if (!transient) throw err;
    await new Promise((r) => setTimeout(r, CONFIRM_RETRY_DELAY_MS));
    return await confirmUpload(id);
  }
}

export function Ga10Upload({ meta = {}, onDone }: Props) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef(0);
  const queueRef = useRef<string[]>([]);

  function patch(id: string, update: Partial<FileEntry>) {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...update } : e)));
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: uploadOne and patch excluded — they are created inside the component but stable via refs; including them causes infinite re-creation loops
  const runNext = useCallback((allEntries: FileEntry[]) => {
    const _queued = allEntries.filter((e) => e.status === 'queued');
    while (activeRef.current < MAX_CONCURRENT && queueRef.current.length > 0) {
      // biome-ignore lint/style/noNonNullAssertion: queueRef.current.length > 0 checked in while condition
      const nextId = queueRef.current.shift()!;
      const entry = allEntries.find((e) => e.id === nextId);
      if (!entry) continue;
      activeRef.current++;
      patch(nextId, { status: 'uploading', progress: 0 });
      uploadOne(entry);
    }
  }, []);

  async function uploadOne(entry: FileEntry) {
    try {
      const file = entry.file;
      if (file.size > MAX_BYTES) throw new Error('File exceeds 100 MB limit.');

      const init = await initUpload({
        name: meta.name || file.name,
        fileName: file.name,
        fileMime: file.type || 'application/octet-stream',
        fileSize: file.size,
        categoryCt: meta.categoryCt,
        description: meta.description,
        tags: meta.tags,
        model: meta.model,
        modelId: meta.modelId,
      });

      patch(entry.id, { progress: 20 });

      const xhr = new XMLHttpRequest();
      await new Promise<void>((resolve, reject) => {
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.round(20 + (ev.loaded / ev.total) * 70);
            patch(entry.id, { progress: pct });
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`PUT failed: ${xhr.status}`));
        };
        xhr.onerror = () => reject(new Error('Network error during upload.'));
        xhr.open('PUT', init.uploadUrl);
        for (const [k, v] of Object.entries(init.requiredHeaders)) xhr.setRequestHeader(k, v);
        xhr.send(file);
      });

      patch(entry.id, { progress: 90 });

      const confirmed = await confirmUploadWithRetry(init.id);
      const scanStatus = (confirmed as { scanStatus?: 'CLEAN' | 'INFECTED' }).scanStatus ?? 'CLEAN';
      patch(entry.id, { status: 'done', progress: 100, scanStatus });
      onDone?.();
    } catch (e) {
      // Surface enough detail to debug confirm failures (they leave PENDING
      // rows hidden by the list filter, so a silent error is worse than ugly).
      let msg: string;
      if (e instanceof ApiError) {
        msg = `Upload confirm failed (${e.status} ${e.code}). The file may need to be re-uploaded.`;
      } else if (e instanceof Error) {
        msg = e.message;
      } else {
        msg = 'Upload failed.';
      }
      patch(entry.id, { status: 'error', error: msg });
    } finally {
      activeRef.current--;
      setEntries((prev) => {
        runNext(prev);
        return prev;
      });
    }
  }

  function enqueue(files: File[]) {
    const newEntries: FileEntry[] = files.map((f) => ({
      id: `${Date.now()}-${Math.random()}`,
      file: f,
      status: 'queued',
      progress: 0,
      error: null,
      scanStatus: null,
    }));
    // CRITICAL: all side effects live OUTSIDE the setState updater. React
    // can invoke updaters more than once under StrictMode / concurrent
    // rendering (and this app has `reactStrictMode: true`). Pushing to
    // `queueRef` from inside the updater would queue the same file twice
    // and `runNext` would fire two PUT/confirm cycles → a duplicate row
    // on the server.
    for (const e of newEntries) {
      queueRef.current.push(e.id);
    }
    setEntries((prev) => [...prev, ...newEntries]);
    // Run the queue drain on the next tick, after the state update is
    // committed. We read the latest entries via the setEntries identity
    // callback (which is single-fire because setTimeout schedules once).
    setTimeout(() => {
      setEntries((current) => {
        runNext(current);
        return current;
      });
    }, 0);
  }

  function onInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length) enqueue(files);
    e.target.value = '';
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) enqueue(files);
  }

  function onDragOver(e: React.DragEvent) {
    e.preventDefault();
    setDragging(true);
  }

  function onDragLeave() {
    setDragging(false);
  }

  function removeEntry(id: string) {
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }

  return (
    <div style={styles.wrap}>
      <div
        style={{ ...styles.dropzone, ...(dragging ? styles.dropzoneDragging : {}) }}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onClick={() => inputRef.current?.click()}
      >
        <span style={styles.dropIcon}>↑</span>
        <span style={styles.dropText}>Drop files here or <strong>click to browse</strong></span>
        <span style={styles.dropHint}>Up to 5 files at once · Max 100 MB each</span>
        <input ref={inputRef} type="file" multiple style={styles.hiddenInput} onChange={onInputChange} />
      </div>

      {entries.length > 0 && (
        <ul style={styles.list}>
          {entries.map((entry) => (
            <li key={entry.id} style={styles.item}>
              <div style={styles.itemTop}>
                <span style={styles.fileName}>{entry.file.name}</span>
                <span style={styles.fileSize}>{formatBytes(entry.file.size)}</span>
                {entry.status === 'done' && entry.scanStatus && (
                  <span style={{ ...styles.badge, ...(entry.scanStatus === 'INFECTED' ? styles.badgeInfected : styles.badgeClean) }}>
                    {entry.scanStatus === 'INFECTED' ? 'Infected' : 'Clean'}
                  </span>
                )}
                {(entry.status === 'done' || entry.status === 'error') && (
                  <button type="button" style={styles.removeBtn} onClick={() => removeEntry(entry.id)}>✕</button>
                )}
              </div>
              {entry.status === 'uploading' && (
                <div style={styles.progressTrack}>
                  <div style={{ ...styles.progressBar, width: `${entry.progress}%` }} />
                </div>
              )}
              {entry.status === 'error' && <p style={styles.entryError}>{entry.error}</p>}
              {entry.status === 'done' && <p style={styles.entryDone}>Uploaded successfully.</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 12 },
  dropzone: {
    border: '2px dashed var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '28px 20px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 6,
    cursor: 'pointer',
    transition: 'border-color 0.15s, background 0.15s',
    background: 'transparent',
  },
  dropzoneDragging: {
    borderColor: 'var(--color-primary)',
    background: 'color-mix(in srgb, var(--color-primary) 5%, transparent)',
  },
  dropIcon: { fontSize: 28, color: 'var(--color-muted)' },
  dropText: { fontSize: 14, color: 'var(--color-fg)' },
  dropHint: { fontSize: 12, color: 'var(--color-muted)' },
  hiddenInput: { display: 'none' },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  item: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '10px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  itemTop: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  fileName: { fontSize: 13, fontWeight: 500, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  fileSize: { fontSize: 12, color: 'var(--color-muted)', flexShrink: 0 },
  badge: { display: 'inline-block', padding: '1px 7px', borderRadius: 8, fontSize: 11, fontWeight: 500, flexShrink: 0 },
  badgeClean: { background: '#d1fae5', color: '#065f46' },
  badgeInfected: { background: '#fee2e2', color: '#991b1b' },
  removeBtn: { background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-muted)', fontSize: 14, padding: '0 4px', flexShrink: 0 },
  progressTrack: { height: 4, background: 'var(--color-border)', borderRadius: 2, overflow: 'hidden' },
  progressBar: { height: '100%', background: 'var(--color-primary)', borderRadius: 2, transition: 'width 0.2s' },
  entryError: { margin: 0, fontSize: 12, color: 'var(--color-danger, #dc2626)' },
  entryDone: { margin: 0, fontSize: 12, color: '#065f46' },
};
