'use client';
import { useState, useCallback } from 'react';
import type { ReportEngine, ReportOutput } from '@ga10/shared';

export interface UseReportOptions {
  templateId?: string;     // UUID â€” direct (backward-compatible)
  reportSlug?: string;     // Human slug â€” resolved via /api/reports/by-slug/[slug]
  params?: Record<string, unknown>;
  output?: ReportOutput;
  engine?: ReportEngine;
  // Local mode: render with the frontend engine but don't persist to storage â€”
  // the server returns the bytes inline and we expose them as a blob URL. Recorded
  // in history as an `isLocal` report (brief Â§16.2, finding P1-7).
  local?: boolean;
}

export interface UseReportResult {
  generate: () => Promise<void>;
  status: 'idle' | 'generating' | 'done' | 'error';
  progress: number | null;
  downloadUrl: string | null;
  error: string | null;
  generatedReportId: string | null;
}

const MAX_POLL_ATTEMPTS = 120;
const POLL_INTERVAL_MS = 1000;

export function useReport({
  templateId: templateIdProp,
  reportSlug,
  params = {},
  output = 'pdf',
  engine = 'auto',
  local = false,
}: UseReportOptions): UseReportResult {
  const [status, setStatus] = useState<'idle' | 'generating' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState<number | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generatedReportId, setGeneratedReportId] = useState<string | null>(null);

  const generate = useCallback(async () => {
    setStatus('generating');
    setProgress(null);
    setDownloadUrl(null);
    setError(null);
    setGeneratedReportId(null);

    try {
      let templateId = templateIdProp;

      // Resolve slug â†’ templateId if needed
      if (!templateId && reportSlug) {
        const slugRes = await fetch(`/api/reports/by-slug/${encodeURIComponent(reportSlug)}`);
        if (!slugRes.ok) throw new Error('Template not found');
        const slugData = await slugRes.json() as { templateId: string };
        templateId = slugData.templateId;
      }

      if (!templateId) throw new Error('templateId or reportSlug is required');

      const csrfMatch = typeof document !== 'undefined' 
        ? document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('ga10_csrf='))?.split('=')[1] 
        : undefined;
      const csrf = csrfMatch ? decodeURIComponent(csrfMatch) : '';

      const genRes = await fetch('/api/reports/generate', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {})
        },
        body: JSON.stringify({ templateId, params, output, engine, local }),
      });

      if (!genRes.ok) {
        const body = await genRes.json().catch(() => ({})) as { error?: { code?: string; details?: unknown } };
        const d = body.error?.details;
        const message = typeof d === 'string' ? d : body.error?.code ?? 'Report generation failed';
        throw new Error(message);
      }

      const genData = await genRes.json() as {
        generatedReportId?: string;
        jobId?: string;
        hash?: string;
        engine: 'frontend' | 'backend';
        local?: boolean;
        contentType?: string;
        contentBase64?: string;
      };

      // Surface the persisted report id for every engine branch (frontend +
      // backend both carry it on genData; local mode persists too). Consumers
      // use it to look up signature status once generation is done.
      setGeneratedReportId(genData.generatedReportId ?? null);

      // Local mode: bytes returned inline â€” expose them as a blob URL (no storage).
      if (genData.local && genData.contentBase64) {
        const bytes = Uint8Array.from(atob(genData.contentBase64), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: genData.contentType ?? 'application/pdf' });
        setDownloadUrl(URL.createObjectURL(blob));
        setStatus('done');
        return;
      }

      // Frontend engine: synchronously done
      if (genData.engine === 'frontend' && genData.generatedReportId) {
        const dlRes = await fetch(`/api/reports/download/${genData.generatedReportId}`);
        if (!dlRes.ok) throw new Error('Failed to get download URL');
        const dlData = await dlRes.json() as { downloadUrl: string };
        setDownloadUrl(dlData.downloadUrl);
        setStatus('done');
        return;
      }

      // Backend engine: poll status until done
      const jobId = genData.jobId;
      if (!jobId) throw new Error('No job ID returned');

      let attempts = 0;
      while (attempts < MAX_POLL_ATTEMPTS) {
        await new Promise<void>((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        attempts++;

        const statusRes = await fetch(`/api/reports/status/${jobId}`);
        if (!statusRes.ok) continue;

        const statusData = await statusRes.json() as {
          status: string;
          progress: number | null;
          error: string | null;
        };

        if (typeof statusData.progress === 'number') {
          setProgress(statusData.progress);
        }

        if (statusData.status === 'done') {
          const dlRes = await fetch(`/api/reports/download/${jobId}`);
          if (!dlRes.ok) throw new Error('Failed to get download URL');
          const dlData = await dlRes.json() as { downloadUrl: string };
          setDownloadUrl(dlData.downloadUrl);
          setStatus('done');
          return;
        }

        if (statusData.status === 'failed') {
          throw new Error(statusData.error ?? 'Report generation failed');
        }
      }

      throw new Error('Report generation timed out');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      setStatus('error');
    }
  }, [templateIdProp, reportSlug, params, output, engine, local]);

  return { generate, status, progress, downloadUrl, error, generatedReportId };
}
