'use client';

// useLibraryUpload — the upload state machine for the library upload dialog.
//
// Picks the single-PUT flow for files <= MULTIPART_THRESHOLD and the
// multipart/resumable flow for larger files. Progress is reported via
// XMLHttpRequest `upload.onprogress` (the `fetch` API exposes no upload
// progress — same reason `Ga10Upload` uses XHR). Multipart parts retry
// individually; an interrupted session can be resumed by re-PUTting only
// the parts the server reports as missing.
//
// Built by LU-4 (Library Upload UI, Wave 1). API client functions live in
// `@/lib/api/library`; the server routes are owned by LU-2 and coded against
// the LU-0 `@ga10/shared` contract.

import type { SyncEntityTypeV2 } from '@ga10/shared';
import { MULTIPART_PART_SIZE, MULTIPART_THRESHOLD } from '@ga10/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api/client';
import {
  abortMultipartUpload,
  completeMultipartUpload,
  confirmFileUpload,
  getLibraryItem,
  getMultipartStatus,
  initFileUpload,
  initMultipartUpload,
  presignMultipartPart,
  replaceFileInit,
} from '@/lib/api/library';
import { enqueueUploadOp } from '@/lib/db/upload-db';
import { writeBlobTransfer } from '@/lib/opfs/worker-bridge';
import { type UploadState, initialState, transition } from '@/lib/upload/state-machine';
import { useConnectivityStore } from '@/store/connectivityStore';

/** Concurrency cap — how many files upload at once (design §8.2). */
export const MAX_CONCURRENT = 5;

/** Per-part retry attempts before a multipart file is marked failed. */
const MAX_PART_RETRIES = 3;

/** Maximum accepted file size (mirrors the server `fileSizeSchema`, 100 MB). */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Library item types accepted by the upload flow. */
export type UploadLibraryType = 'document' | 'image' | 'audio' | 'video';

/**
 * Per-file lifecycle states. `queued` → `uploading` → `processing`
 * (confirm/complete in flight) → `scanning` (awaiting the WS scan result)
 * → `clean` | `infected`. `error` is terminal-but-retryable.
 */
export type UploadFileState =
  | 'queued'
  | 'uploading'
  | 'processing'
  | 'scanning'
  | 'clean'
  | 'infected'
  | 'error'
  // UPL-007: the file was staged offline (written to OPFS + enqueued as an
  // uploadOp). The upload worker uploads it transparently on reconnect.
  | 'pending';

/** A translatable error: a `library.upload.error.*` key plus ICU values. */
export interface UploadError {
  key:
    | 'sizeTooLarge'
    | 'typeNotAllowed'
    | 'magicByteMismatch'
    | 'scanFailed'
    | 'infected'
    | 'uploadFailed'
    | 'networkError'
    | 'rateLimited';
  values?: Record<string, string | number>;
}

/** One file in the upload queue. */
export interface UploadFileEntry {
  id: string;
  file: File;
  /** Per-row editable display name; defaults to the file name. */
  name: string;
  state: UploadFileState;
  /** 0–100 upload progress. */
  progress: number;
  error: UploadError | null;
  /** The created library item id, set once init succeeds. */
  libraryId: string | null;
}

/** Shared batch metadata applied to every file in the queue. */
export interface BatchMetadata {
  categoryCt: string;
  tags: string[];
  officeId: string;
}

/** Maps a `File` to a library `type` from its MIME prefix. */
export function inferLibraryType(file: File): UploadLibraryType {
  const mime = file.type || '';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  return 'document';
}

/** Resume-state stored per multipart session in `sessionStorage`. */
interface PersistedSession {
  sessionId: string;
  fileName: string;
  fileSize: number;
}

const RESUME_STORAGE_KEY = 'ga10_library_multipart_resume';

function loadPersistedSessions(): PersistedSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(RESUME_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PersistedSession[]) : [];
  } catch {
    return [];
  }
}

function persistSession(s: PersistedSession): void {
  if (typeof window === 'undefined') return;
  const all = loadPersistedSessions().filter((x) => x.sessionId !== s.sessionId);
  all.push(s);
  try {
    window.sessionStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // sessionStorage may be unavailable (private mode) — resume is best-effort.
  }
}

function forgetSession(sessionId: string): void {
  if (typeof window === 'undefined') return;
  const all = loadPersistedSessions().filter((x) => x.sessionId !== sessionId);
  try {
    window.sessionStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // best-effort
  }
}

/**
 * Reads the first string in a Zod-flattened `fieldErrors` array, e.g.
 * `{ fileMime: ['magic_byte_mismatch'] }` → `'magic_byte_mismatch'`.
 * The confirm pipeline throws `ValidationError` (HTTP 400 / code `invalid`)
 * with these field-keyed details — the message lives in `details`, not `code`.
 */
function detailField(details: unknown, field: string): string | undefined {
  if (typeof details !== 'object' || details === null) return undefined;
  const value = (details as Record<string, unknown>)[field];
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return undefined;
}

/** Translates an unknown thrown value into an {@link UploadError}. */
function toUploadError(e: unknown, fileName: string): UploadError {
  if (e instanceof ApiError) {
    // Rate limit — the init endpoints are capped per user (RateLimitError).
    if (e.status === 429) return { key: 'rateLimited' };

    // The confirm pipeline rejects via `ValidationError` (HTTP 400, top-level
    // code `invalid`); the real reason is carried in `details`. A direct 422
    // (legacy/edge mapping) is treated as a magic-byte mismatch too.
    const mimeDetail = detailField(e.details, 'fileMime');
    const sizeDetail = detailField(e.details, 'fileSize');
    if (e.code === 'magic_byte_mismatch' || mimeDetail === 'magic_byte_mismatch' || e.status === 422) {
      return { key: 'magicByteMismatch', values: { fileName } };
    }
    // An unsupported MIME at init surfaces as `fileMime: ['unsupported mime: …']`.
    if (e.code === 'file_type_not_allowed' || mimeDetail?.startsWith('unsupported mime')) {
      return { key: 'typeNotAllowed', values: { fileName } };
    }
    // A real-object size that disagrees with the declared size (HeadObject).
    if (sizeDetail) {
      return { key: 'sizeTooLarge', values: { fileName, maxMb: Math.round(MAX_FILE_BYTES / (1024 * 1024)) } };
    }
    // The download gate (not the upload path, but defensive): a not-yet-clean
    // or infected file.
    if (e.code === 'file_infected') return { key: 'infected', values: { fileName } };
    if (e.code === 'file_scan_pending') return { key: 'scanFailed', values: { fileName } };
    return { key: 'uploadFailed', values: { fileName } };
  }
  if (e instanceof UploadAbortedError) {
    return { key: 'networkError' };
  }
  return { key: 'uploadFailed', values: { fileName } };
}

/** Thrown when an upload is cancelled by the user. */
class UploadAbortedError extends Error {
  constructor() {
    super('upload_aborted');
    this.name = 'UploadAbortedError';
  }
}

/**
 * PUTs a `Blob` to a presigned URL via XHR, reporting progress through
 * `onProgress`. Resolves with the response `ETag` header (needed for the
 * multipart `complete` call; empty for single-PUT). Rejects on HTTP error,
 * network failure, or abort.
 */
function putWithProgress(
  url: string,
  body: Blob,
  headers: Record<string, string>,
  onProgress: (loaded: number, total: number) => void,
  registerXhr: (xhr: XMLHttpRequest) => void,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    registerXhr(xhr);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onProgress(ev.loaded, ev.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.getResponseHeader('ETag') ?? '');
      } else {
        reject(new ApiError(xhr.status, 'upload_failed'));
      }
    };
    xhr.onerror = () => reject(new Error('network_error'));
    xhr.onabort = () => reject(new UploadAbortedError());
    xhr.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.send(body);
  });
}

interface UseLibraryUploadOptions {
  /**
   * Replace mode: when set, the dialog uploads a single file that replaces
   * the file on this existing library item via `POST /api/library/[id]/replace`.
   * Otherwise the queue creates one new library item per file.
   */
  replaceItemId?: string;
  /** Called once after every queued file reaches a terminal state. */
  onAllSettled?: () => void;
}

interface UseLibraryUploadReturn {
  entries: UploadFileEntry[];
  metadata: BatchMetadata;
  setMetadata: (next: Partial<BatchMetadata>) => void;
  /** Add files to the queue (validated; rejected files surface as `error`). */
  addFiles: (files: File[]) => void;
  /** Rename a queued file. */
  renameEntry: (id: string, name: string) => void;
  /** Remove a file from the queue (aborts it if in flight). */
  removeEntry: (id: string) => void;
  /** Retry a failed file. */
  retryEntry: (id: string) => void;
  /** Start uploading every queued file. */
  startUpload: () => void;
  /** Abort all in-flight uploads and clear the queue. */
  cancelAll: () => void;
  /** Reset to an empty queue (in-flight uploads are aborted). */
  reset: () => void;
  /** True while any file is uploading/processing. */
  isUploading: boolean;
  /** Count of files in a terminal success/scan state. */
  doneCount: number;
  /** True once every file settled and at least one succeeded. */
  allSettled: boolean;
  /**
   * Feed a `notification:new` WebSocket payload in: rows in the `scanning`
   * state whose `libraryId` matches flip to `clean` or `infected`.
   */
  handleScanNotification: (payload: {
    id: string;
    level: 'info' | 'warning' | 'error' | 'success';
  }) => void;
}

/**
 * The library upload state machine. Drives {@link UploadFileEntry} rows
 * through init → PUT → confirm/complete → scan. Resilient to interrupted
 * multipart sessions via `sessionStorage` resume hints.
 */
export function useLibraryUpload(options: UseLibraryUploadOptions = {}): UseLibraryUploadReturn {
  const { replaceItemId } = options;
  const [entries, setEntries] = useState<UploadFileEntry[]>([]);
  const [metadata, setMetadataState] = useState<BatchMetadata>({
    categoryCt: '',
    tags: [],
    officeId: '',
  });

  // Refs avoid stale closures inside the async upload loop.
  const activeRef = useRef(0);
  const queueRef = useRef<string[]>([]);
  const xhrMapRef = useRef<Map<string, XMLHttpRequest>>(new Map());
  const cancelledRef = useRef<Set<string>>(new Set());
  // entry id → active multipart session id, for server-side abort on cancel.
  const sessionMapRef = useRef<Map<string, string>>(new Map());
  const metadataRef = useRef(metadata);
  metadataRef.current = metadata;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const settledNotifiedRef = useRef(false);

  const patch = useCallback((id: string, update: Partial<UploadFileEntry>) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...update } : e)));
  }, []);

  const setMetadata = useCallback((next: Partial<BatchMetadata>) => {
    setMetadataState((prev) => ({ ...prev, ...next }));
  }, []);

  // ── Single-PUT flow (file <= MULTIPART_THRESHOLD) ──────────────────────────
  const uploadSinglePut = useCallback(
    async (entry: UploadFileEntry): Promise<void> => {
      const file = entry.file;
      const meta = metadataRef.current;
      const tags = meta.tags.filter(Boolean);

      const init = replaceItemId
        ? await replaceFileInit(replaceItemId, {
            fileName: file.name,
            fileMime: file.type || 'application/octet-stream',
            fileSize: file.size,
          })
        : await initFileUpload({
            name: entry.name || file.name,
            type: inferLibraryType(file),
            fileName: file.name,
            fileMime: file.type || 'application/octet-stream',
            fileSize: file.size,
            categoryCt: meta.categoryCt || undefined,
            tags: tags.length ? tags : undefined,
            officeId: meta.officeId || undefined,
          });

      // `replaceFileInit` and `initFileUpload` both resolve to UploadInitResult, but
      // the resolved object may carry a `libraryId` alias on the replace path — read
      // through a permissive record so we tolerate either field without `any`.
      const initRecord = init as unknown as Record<string, unknown>;
      const libraryId = ('libraryId' in initRecord ? initRecord.libraryId : initRecord.id) as string;
      const uploadUrl = ('uploadUrl' in initRecord ? initRecord.uploadUrl : '') as string;
      const requiredHeaders = ('requiredHeaders' in initRecord ? initRecord.requiredHeaders : {}) as Record<string, string>;

      patch(entry.id, { libraryId, progress: 5 });

      await putWithProgress(
        uploadUrl,
        file,
        requiredHeaders,
        (loaded, total) => {
          patch(entry.id, { progress: Math.round((loaded / total) * 95) });
        },
        (xhr) => xhrMapRef.current.set(entry.id, xhr),
      );

      if (cancelledRef.current.has(entry.id)) throw new UploadAbortedError();

      patch(entry.id, { state: 'processing', progress: 98 });
      await confirmFileUpload(libraryId);
    },
    [patch, replaceItemId],
  );

  // ── Multipart / resumable flow (file > MULTIPART_THRESHOLD) ────────────────
  const uploadMultipart = useCallback(
    async (entry: UploadFileEntry): Promise<void> => {
      const file = entry.file;
      const meta = metadataRef.current;
      const tags = meta.tags.filter(Boolean);

      let session: any;
      let libraryId: string;

      if (replaceItemId) {
        const replaceInit = await replaceFileInit(replaceItemId, {
          fileName: file.name,
          fileMime: file.type || 'application/octet-stream',
          fileSize: file.size,
        });
        if (!('session' in replaceInit)) {
          throw new Error('Backend returned single mode for multipart upload');
        }
        session = replaceInit.session;
        libraryId = replaceItemId;
      } else {
        const init = await initMultipartUpload({
          name: entry.name || file.name,
          type: inferLibraryType(file),
          fileName: file.name,
          fileMime: file.type || 'application/octet-stream',
          fileSize: file.size,
          categoryCt: meta.categoryCt || undefined,
          tags: tags.length ? tags : undefined,
          officeId: meta.officeId || undefined,
        });
        session = init;
        libraryId = init.libraryId;
      }

      patch(entry.id, { libraryId });
      sessionMapRef.current.set(entry.id, session.sessionId);

      const partSize = session.partSize || MULTIPART_PART_SIZE;
      const totalParts = session.totalParts || Math.ceil(file.size / partSize);

      // Resume: only PUT parts the server still considers missing.
      let alreadyDone: number[] = [];
      try {
        const status = await getMultipartStatus(session.sessionId);
        alreadyDone = status.uploadedParts;
      } catch {
        // Fresh session — server may 404 a not-yet-listable upload; PUT all parts.
      }
      const doneSet = new Set(alreadyDone);
      persistSession({ sessionId: session.sessionId, fileName: file.name, fileSize: file.size });

      // Tracks bytes uploaded per part for an aggregate progress bar.
      const partProgress = new Map<number, number>();
      for (const p of doneSet) partProgress.set(p, partSizeOf(p, totalParts, partSize, file.size));
      const reportProgress = () => {
        let loaded = 0;
        for (const v of partProgress.values()) loaded += v;
        patch(entry.id, { progress: Math.min(97, Math.round((loaded / file.size) * 97)) });
      };
      reportProgress();

      const collected: Array<{ partNumber: number; etag: string }> = [];

      for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
        if (cancelledRef.current.has(entry.id)) throw new UploadAbortedError();
        if (doneSet.has(partNumber)) continue;

        const start = (partNumber - 1) * partSize;
        const blob = file.slice(start, Math.min(start + partSize, file.size));

        let etag = '';
        let attempt = 0;
        for (;;) {
          try {
            const { uploadUrl } = await presignMultipartPart(session.sessionId, partNumber);
            etag = await putWithProgress(
              uploadUrl,
              blob,
              {},
              (loaded) => {
                partProgress.set(partNumber, loaded);
                reportProgress();
              },
              (xhr) => xhrMapRef.current.set(entry.id, xhr),
            );
            break;
          } catch (e) {
            if (e instanceof UploadAbortedError) throw e;
            attempt += 1;
            if (attempt >= MAX_PART_RETRIES) throw e;
            // Exponential backoff before the next part attempt.
            await delay(2 ** attempt * 250);
          }
        }
        partProgress.set(partNumber, blob.size);
        reportProgress();
        collected.push({ partNumber, etag });
      }

      if (cancelledRef.current.has(entry.id)) throw new UploadAbortedError();

      patch(entry.id, { state: 'processing', progress: 99 });
      await completeMultipartUpload(session.sessionId, { parts: collected });
      forgetSession(session.sessionId);
      sessionMapRef.current.delete(entry.id);
    },
    [patch],
  );

  // ── Offline staging (UPL-007) ───────────────────────────────────────────────
  // When the app is offline, write the file's bytes to OPFS and enqueue an
  // `uploadOp`; the upload worker (`workers/upload.worker.ts`) drains the queue
  // on reconnect. The per-file state-machine drives the badge to `pending`.
  const stageOffline = useCallback(
    async (entry: UploadFileEntry): Promise<void> => {
      let machine: UploadState = transition(initialState, {
        type: 'PICK',
        file: entry.file,
        entityType: 'library' satisfies SyncEntityTypeV2,
        entityId: entry.id,
      });
      const uploadOpId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const opfsPath = `uploads/${uploadOpId}-${entry.file.name}`;

      // Persist the bytes off-thread (transfer = zero copy), then enqueue.
      const buffer = await entry.file.arrayBuffer();
      await writeBlobTransfer(opfsPath, buffer);
      await enqueueUploadOp({
        id: uploadOpId,
        entityType: 'library',
        entityId: entry.id,
        opfsPath,
        fileName: entry.file.name,
        fileMime: entry.file.type || 'application/octet-stream',
        fileSize: entry.file.size,
      });

      machine = transition(machine, { type: 'OFFLINE_DETECTED', uploadOpId });
      machine = transition(machine, { type: 'STAGED' });
      void machine; // machine state mirrored onto the entry badge below
      patch(entry.id, { state: 'pending', progress: 0, error: null });
    },
    [patch],
  );

  // ── Per-file driver ────────────────────────────────────────────────────────
  // biome-ignore lint/correctness/useExhaustiveDependencies: `drain` is declared after `uploadOne` and itself calls `uploadOne` (a deliberate cycle); both are `useCallback`-stable so the forward reference is safe — adding it as a dep is impossible without a TDZ error.
  const uploadOne = useCallback(
    async (entry: UploadFileEntry): Promise<void> => {
      // Offline branch: stage to OPFS + enqueue rather than hitting the network.
      // Replace mode is online-only (it mutates an existing item server-side).
      const offline = useConnectivityStore.getState().status === 'offline';
      if (offline && !replaceItemId) {
        try {
          await stageOffline(entry);
        } catch (e) {
          patch(entry.id, { state: 'error', error: toUploadError(e, entry.file.name) });
        } finally {
          xhrMapRef.current.delete(entry.id);
          activeRef.current -= 1;
          setEntries((prev) => {
            drain(prev);
            return prev;
          });
        }
        return;
      }
      patch(entry.id, { state: 'uploading', progress: 0, error: null });
      try {
        if (entry.file.size > MULTIPART_THRESHOLD) {
          await uploadMultipart(entry);
        } else {
          await uploadSinglePut(entry);
        }
        // Confirm/complete returned: the file now awaits the background scan.
        patch(entry.id, { state: 'scanning', progress: 100 });
      } catch (e) {
        if (e instanceof UploadAbortedError) {
          // Cancelled rows are removed by removeEntry/cancelAll — nothing to mark.
          return;
        }
        patch(entry.id, { state: 'error', error: toUploadError(e, entry.file.name) });
      } finally {
        xhrMapRef.current.delete(entry.id);
        activeRef.current -= 1;
        // Drain the queue from the latest state.
        setEntries((prev) => {
          drain(prev);
          return prev;
        });
      }
    },
    [patch, uploadMultipart, uploadSinglePut, stageOffline, replaceItemId],
  );

  // Pulls queued ids while under the concurrency cap.
  // biome-ignore lint/correctness/useExhaustiveDependencies: uploadOne is stable; including it would re-create drain and the queue refs
  const drain = useCallback((current: UploadFileEntry[]) => {
    while (activeRef.current < MAX_CONCURRENT && queueRef.current.length > 0) {
      const nextId = queueRef.current.shift();
      if (!nextId) break;
      const entry = current.find((e) => e.id === nextId);
      if (!entry || entry.state !== 'queued') continue;
      activeRef.current += 1;
      void uploadOne(entry);
    }
  }, []);

  const startUpload = useCallback(() => {
    settledNotifiedRef.current = false;
    setEntries((prev) => {
      const queued = prev.filter((e) => e.state === 'queued' || e.state === 'error');
      for (const e of queued) {
        if (!queueRef.current.includes(e.id)) queueRef.current.push(e.id);
      }
      const next = prev.map((e) =>
        e.state === 'error' ? { ...e, state: 'queued' as const, error: null, progress: 0 } : e,
      );
      setTimeout(() => drain(next), 0);
      return next;
    });
  }, [drain]);

  const addFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      // Replace mode accepts exactly one file — the latest selection wins.
      const accepted = replaceItemId ? files.slice(-1) : files;
      const newEntries: UploadFileEntry[] = accepted.map((file) => {
        const tooLarge = file.size > MAX_FILE_BYTES;
        return {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file,
          name: file.name,
          state: tooLarge ? ('error' as const) : ('queued' as const),
          progress: 0,
          error: tooLarge
            ? {
                key: 'sizeTooLarge' as const,
                values: {
                  fileName: file.name,
                  maxMb: Math.round(MAX_FILE_BYTES / (1024 * 1024)),
                },
              }
            : null,
          libraryId: null,
        };
      });
      setEntries((prev) => (replaceItemId ? newEntries : [...prev, ...newEntries]));
    },
    [replaceItemId],
  );

  const renameEntry = useCallback(
    (id: string, name: string) => patch(id, { name }),
    [patch],
  );

  const removeEntry = useCallback((id: string) => {
    cancelledRef.current.add(id);
    xhrMapRef.current.get(id)?.abort();
    xhrMapRef.current.delete(id);
    queueRef.current = queueRef.current.filter((q) => q !== id);
    // Release the S3 multipart upload server-side so no orphan parts linger.
    const sessionId = sessionMapRef.current.get(id);
    if (sessionId) {
      sessionMapRef.current.delete(id);
      forgetSession(sessionId);
      void abortMultipartUpload(sessionId).catch(() => {
        // Best-effort — the orphan sweep (design §8.4) is the backstop.
      });
    }
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const retryEntry = useCallback(
    (id: string) => {
      cancelledRef.current.delete(id);
      patch(id, { state: 'queued', error: null, progress: 0 });
      if (!queueRef.current.includes(id)) queueRef.current.push(id);
      setEntries((prev) => {
        setTimeout(() => drain(prev), 0);
        return prev;
      });
    },
    [drain, patch],
  );

  const cancelAll = useCallback(() => {
    for (const xhr of xhrMapRef.current.values()) xhr.abort();
    for (const e of entries) cancelledRef.current.add(e.id);
    // Abort every in-flight multipart upload server-side.
    for (const sessionId of sessionMapRef.current.values()) {
      forgetSession(sessionId);
      void abortMultipartUpload(sessionId).catch(() => {
        // Best-effort — the orphan sweep (design §8.4) is the backstop.
      });
    }
    sessionMapRef.current.clear();
    xhrMapRef.current.clear();
    queueRef.current = [];
    activeRef.current = 0;
    setEntries([]);
  }, [entries]);

  const reset = useCallback(() => {
    cancelAll();
    cancelledRef.current.clear();
    settledNotifiedRef.current = false;
  }, [cancelAll]);

  // ── Scan-result WebSocket feedback ─────────────────────────────────────────
  // The `library-scan` worker job (LU-3) emits `notification:new` to the
  // uploader's channel when a scan finishes. The payload `id` is the
  // libraryId; `level` is `success` (clean) or `error` (infected).
  const handleScanNotification = useCallback(
    (payload: { id: string; level: 'info' | 'warning' | 'error' | 'success' }) => {
      setEntries((prev) =>
        prev.map((e) => {
          if (e.libraryId !== payload.id || e.state !== 'scanning') return e;
          if (payload.level === 'error') {
            return {
              ...e,
              state: 'infected' as const,
              error: { key: 'infected', values: { fileName: e.file.name } },
            };
          }
          return { ...e, state: 'clean' as const };
        }),
      );
    },
    [],
  );

  // ── Settled notification ───────────────────────────────────────────────────
  const isUploading = entries.some(
    (e) => e.state === 'uploading' || e.state === 'processing',
  );
  // `pending` (staged offline) is terminal-and-successful for this session: the
  // file is durably queued; the upload worker finishes it on reconnect.
  const terminalStates: UploadFileState[] = ['clean', 'infected', 'error', 'scanning', 'pending'];
  const allTerminal =
    entries.length > 0 && entries.every((e) => terminalStates.includes(e.state));
  const succeeded = entries.some(
    (e) => e.state === 'clean' || e.state === 'scanning' || e.state === 'pending',
  );
  const doneCount = entries.filter(
    (e) => e.state === 'clean' || e.state === 'scanning' || e.state === 'pending',
  ).length;

  useEffect(() => {
    if (allTerminal && !settledNotifiedRef.current) {
      settledNotifiedRef.current = true;
      optionsRef.current.onAllSettled?.();
    }
    if (!allTerminal) settledNotifiedRef.current = false;
  }, [allTerminal]);

  // Abort everything if the hook unmounts mid-flight.
  useEffect(() => {
    const xhrMap = xhrMapRef.current;
    return () => {
      for (const xhr of xhrMap.values()) xhr.abort();
    };
  }, []);

  // Polling fallback: if the WebSocket notification is missed, poll every 5s
  // for entries still in scanning state so they eventually resolve.
  useEffect(() => {
    const interval = setInterval(async () => {
      const scanning = entriesRef.current.filter((e) => e.state === 'scanning' && e.libraryId);
      for (const entry of scanning) {
        try {
          const item = await getLibraryItem(entry.libraryId!);
          if (item.scanStatus === 'CLEAN') {
            patch(entry.id, { state: 'clean' });
          } else if (item.scanStatus === 'INFECTED') {
            patch(entry.id, {
              state: 'infected',
              error: { key: 'infected', values: { fileName: entry.file.name } },
            });
          } else if (item.scanStatus === 'FAILED') {
            patch(entry.id, {
              state: 'error',
              error: { key: 'scanFailed', values: { fileName: entry.file.name } },
            });
          }
        } catch {
          // best-effort — the WS notification is the primary path
        }
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [patch]);

  return {
    entries,
    metadata,
    setMetadata,
    addFiles,
    renameEntry,
    removeEntry,
    retryEntry,
    startUpload,
    cancelAll,
    reset,
    isUploading,
    doneCount,
    allSettled: allTerminal && succeeded,
    handleScanNotification,
  };
}

/** Size in bytes of part `n` of a `totalParts`-part upload. */
function partSizeOf(
  n: number,
  totalParts: number,
  partSize: number,
  fileSize: number,
): number {
  if (n < totalParts) return partSize;
  return fileSize - (totalParts - 1) * partSize;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
