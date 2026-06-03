'use client';
import { useCallback, useState } from 'react';
import type { CanvasState, RecognizedBlockType, RecognizedSpec } from '@ga10/shared';

export type ImportStatus = 'idle' | 'analyzing' | 'review' | 'generating' | 'error';
export type ApplyMode = 'replace' | 'create';

interface GenerateResult {
  canvasState: CanvasState;
  templateId?: string;
}

export interface UseDocumentImport {
  status: ImportStatus;
  spec: RecognizedSpec | null;
  errorCode: string | null;
  analyze: (file: File, instruction?: string) => Promise<void>;
  deleteBlock: (id: string) => void;
  setBlockType: (id: string, type: RecognizedBlockType) => void;
  generate: (mode: ApplyMode, templateName?: string) => Promise<GenerateResult | null>;
  reset: () => void;
}

export function useDocumentImport(): UseDocumentImport {
  const [status, setStatus] = useState<ImportStatus>('idle');
  const [spec, setSpec] = useState<RecognizedSpec | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  // _instruction: reserved for the AI-refine phase (F4); unused in F1
  const analyze = useCallback(async (file: File, _instruction?: string) => {
    setStatus('analyzing');
    setErrorCode(null);
    try {
      const fd = new FormData();
      fd.set('file', file);
      const res = await fetch('/api/reports/ai/import-document', { method: 'POST', credentials: 'include', body: fd });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
        throw new Error(body.error?.code ?? `error_${res.status}`);
      }
      const data = (await res.json()) as { spec: RecognizedSpec };
      setSpec(data.spec);
      setStatus('review');
    } catch (err) {
      setErrorCode(err instanceof Error ? err.message : 'error');
      setStatus('error');
    }
  }, []);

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

  const generate = useCallback(
    async (mode: ApplyMode, templateName?: string): Promise<GenerateResult | null> => {
      if (!spec) return null;
      setStatus('generating');
      try {
        const res = await fetch('/api/reports/ai/import-document/generate', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ spec, mode, templateName }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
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

  const reset = useCallback(() => {
    setStatus('idle');
    setSpec(null);
    setErrorCode(null);
  }, []);

  return { status, spec, errorCode, analyze, deleteBlock, setBlockType, generate, reset };
}
