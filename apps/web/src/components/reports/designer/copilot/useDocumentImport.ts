'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CanvasState, RecognizedBlockType, RecognizedBbox, RecognizedSpec } from '@ga10/shared';
import { useWebSocket } from '@/hooks/useWebSocket';
import { getCsrfToken } from '@/lib/api/client';

export type ImportStatus = 'idle' | 'analyzing' | 'converting' | 'review' | 'generating' | 'refining' | 'error';
export type ApplyMode = 'replace' | 'create';

// Extract the dev-only `error.details` the API returns (a message string or a
// Zod flatten) so the UI can surface the real cause instead of a generic label.
function detailOf(error: { details?: unknown } | undefined): string | null {
  if (error?.details == null) return null;
  return typeof error.details === 'string' ? error.details : JSON.stringify(error.details);
}

interface GenerateResult {
  canvasState: CanvasState;
  templateId?: string;
}

export interface UseDocumentImport {
  status: ImportStatus;
  spec: RecognizedSpec | null;
  errorCode: string | null;
  errorDetail: string | null;
  previewImage: string | null;
  previewMimeType: string;
  analyze: (file: File, instruction?: string) => Promise<void>;
  deleteBlock: (id: string) => void;
  setBlockType: (id: string, type: RecognizedBlockType) => void;
  setBlockBbox: (id: string, bbox: RecognizedBbox) => void;
  setBlockBinding: (id: string, binding: string) => void;
  generate: (mode: ApplyMode, templateName?: string) => Promise<GenerateResult | null>;
  refine: (instruction: string) => Promise<void>;
  reset: () => void;
}

export function useDocumentImport(): UseDocumentImport {
  const [status, setStatus] = useState<ImportStatus>('idle');
  const [spec, setSpec] = useState<RecognizedSpec | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewMimeType, setPreviewMimeType] = useState<string>('image/png');

  const pendingRef = useRef<{ jobId: string; importId: string } | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPending = useCallback(() => {
    pendingRef.current = null;
    if (timeoutRef.current) { clearTimeout(timeoutRef.current); timeoutRef.current = null; }
  }, []);

  const recognizeConverted = useCallback(async (importId: string) => {
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/api/reports/ai/import-document/recognize-converted', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ importId }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: { code?: string; details?: unknown } };
        setErrorDetail(detailOf(b.error));
        throw new Error(b.error?.code ?? `error_${res.status}`);
      }
      const data = (await res.json()) as { spec: RecognizedSpec; previewImage?: string; previewMimeType?: string };
      setSpec(data.spec);
      setPreviewImage(data.previewImage ?? null);
      setPreviewMimeType(data.previewMimeType ?? 'image/png');
      setStatus('review');
    } catch (err) {
      setErrorCode(err instanceof Error ? err.message : 'error');
      setStatus('error');
    }
  }, []);

  useWebSocket({
    onMessage: (event, payload) => {
      const p = pendingRef.current;
      if (!p) return;
      const data = payload as { jobId?: string };
      if (data?.jobId !== p.jobId) return;
      if (event === 'job:done') {
        const { importId } = p;
        clearPending();
        void recognizeConverted(importId);
      } else if (event === 'job:error') {
        clearPending();
        setErrorCode('conversion_failed');
        setStatus('error');
      }
    },
  });

  // Clear any pending timeout on unmount.
  useEffect(() => () => { if (timeoutRef.current) clearTimeout(timeoutRef.current); }, []);

  // _instruction: reserved for the AI-refine phase (F4); unused in F1
  const analyze = useCallback(async (file: File, _instruction?: string) => {
    setStatus('analyzing');
    setErrorCode(null);
    setErrorDetail(null);
    try {
      const fd = new FormData();
      fd.set('file', file);
      const csrf = getCsrfToken();
      const res = await fetch('/api/reports/ai/import-document', {
        method: 'POST', credentials: 'include',
        headers: { ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: fd,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; details?: unknown } };
        setErrorDetail(detailOf(body.error));
        throw new Error(body.error?.code ?? `error_${res.status}`);
      }
      const data = (await res.json()) as { spec?: RecognizedSpec; previewImage?: string; previewMimeType?: string; async?: boolean; importId?: string; jobId?: string };
      if (data.async && data.importId && data.jobId) {
        pendingRef.current = { jobId: data.jobId, importId: data.importId };
        setStatus('converting');
        // Safety net: if the ws event never arrives (worker down / dropped event),
        // don't hang in `converting` forever.
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        timeoutRef.current = setTimeout(() => {
          if (pendingRef.current) { clearPending(); setErrorCode('conversion_timeout'); setStatus('error'); }
        }, 120_000);
        return;
      }
      if (data.spec) { setSpec(data.spec); setPreviewImage(data.previewImage ?? null); setPreviewMimeType(data.previewMimeType ?? 'image/png'); setStatus('review'); return; }
      throw new Error('bad_response');
    } catch (err) {
      setErrorCode(err instanceof Error ? err.message : 'error');
      setStatus('error');
    }
  }, [clearPending]);

  const deleteBlock = useCallback((id: string) => {
    setSpec((s) =>
      s
        ? { ...s, pages: s.pages.map((p) => ({ ...p, blocks: p.blocks.filter((b) => b.id !== id) })) }
        : s,
    );
  }, []);

  const setBlockType = useCallback((id: string, type: RecognizedBlockType) => {
    setSpec((s) =>
      s
        ? { ...s, pages: s.pages.map((p) => ({ ...p, blocks: p.blocks.map((b) => (b.id === id ? { ...b, type } : b)) })) }
        : s,
    );
  }, []);

  const setBlockBbox = useCallback((id: string, bbox: RecognizedBbox) => {
    setSpec((s) =>
      s
        ? { ...s, pages: s.pages.map((p) => ({ ...p, blocks: p.blocks.map((b) => (b.id === id ? { ...b, bbox } : b)) })) }
        : s,
    );
  }, []);

  const setBlockBinding = useCallback((id: string, binding: string) => {
    const trimmed = binding.trim();
    setSpec((s) =>
      s
        ? {
            ...s,
            pages: s.pages.map((p) => ({
              ...p,
              blocks: p.blocks.map((b) => {
                if (b.id !== id) return b;
                if (!trimmed) { const { binding: _binding, ...rest } = b; return rest; }
                return { ...b, binding: trimmed };
              }),
            })),
          }
        : s,
    );
  }, []);

  const generate = useCallback(
    async (mode: ApplyMode, templateName?: string): Promise<GenerateResult | null> => {
      if (!spec) return null;
      setStatus('generating');
      setErrorCode(null);
      setErrorDetail(null);
      try {
        const csrf = getCsrfToken();
        const res = await fetch('/api/reports/ai/import-document/generate', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
          body: JSON.stringify({ spec, mode, templateName }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; details?: unknown } };
          setErrorDetail(detailOf(body.error));
          throw new Error(body.error?.code ?? `error_${res.status}`);
        }
        const result = (await res.json()) as GenerateResult;
        setStatus('review');
        return result;
      } catch (err) {
        setErrorCode(err instanceof Error ? err.message : 'error');
        setStatus('error');
        return null;
      }
    },
    [spec],
  );

  const refine = useCallback(async (instruction: string) => {
    if (!spec) return;
    setStatus('refining');
    setErrorCode(null);
    setErrorDetail(null);
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/api/reports/ai/import-document/refine', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ spec, instruction }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: { code?: string; details?: unknown } };
        setErrorDetail(detailOf(b.error));
        throw new Error(b.error?.code ?? `error_${res.status}`);
      }
      const data = (await res.json()) as { spec: RecognizedSpec };
      setSpec(data.spec);
      setStatus('review');
    } catch (err) {
      setErrorCode(err instanceof Error ? err.message : 'error');
      setStatus('error');
    }
  }, [spec]);

  const reset = useCallback(() => {
    clearPending();
    setStatus('idle');
    setSpec(null);
    setErrorCode(null);
    setErrorDetail(null);
    setPreviewImage(null);
    setPreviewMimeType('image/png');
  }, [clearPending]);

  return { status, spec, errorCode, errorDetail, previewImage, previewMimeType, analyze, deleteBlock, setBlockType, setBlockBbox, setBlockBinding, generate, refine, reset };
}
