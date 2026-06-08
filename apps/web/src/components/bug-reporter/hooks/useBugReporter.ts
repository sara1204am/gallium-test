'use client';

import { useCallback, useEffect, useState } from 'react';
import { useEventBufferStore, type ConsoleErrorEntry } from '@/store/event-buffer.store';
import { me, type AuthUser } from '@/lib/api/auth';
import { getCsrfToken } from '@/lib/api/client';
import type { BugReportFormValues } from '../schemas/bug-report-form.schema';

export interface ReportSubmitMeta {
  title: string;
  description: string;
  steps?: string;
  severity: 'low' | 'medium' | 'high';
  pageUrl: string;
  userAgent: string;
  recentActions: Array<Record<string, unknown>>;
  consoleErrors: ConsoleErrorEntry[];
}

export interface ReportSubmitInput {
  values: BugReportFormValues;
  screenshot?: Blob | null;
  video?: Blob | null;
}

export interface ReportSubmitOk {
  ok: true;
  id: string;
  jobId: string;
}
export interface ReportSubmitErr {
  ok: false;
  code: 'too_large' | 'rate_limited' | 'network' | 'generic';
  message?: string;
}

export type ReportSubmitResult = ReportSubmitOk | ReportSubmitErr;

export interface BugReporterContext {
  pageUrl: string;
  userAgent: string;
  recentActions: Array<Record<string, unknown>>;
  consoleErrors: ConsoleErrorEntry[];
  user: AuthUser | null;
}

const MAX_BYTES = 10 * 1024 * 1024;

export function useBugReporter() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    let cancelled = false;
    me()
      .then((r) => {
        if (!cancelled) setUser(r.user);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const captureContext = useCallback((): BugReporterContext => {
    const buffer = useEventBufferStore.getState();
    return {
      pageUrl: typeof window !== 'undefined' ? window.location.href : '',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      recentActions: buffer.getRecent() as unknown as Array<Record<string, unknown>>,
      consoleErrors: buffer.getConsoleErrors(),
      user,
    };
  }, [user]);

  const checkRecent = useCallback(async (pageUrl: string): Promise<{ count: number; lastReportId: string | null }> => {
    try {
      const res = await fetch(
        `/api/bug-reports/recent?pageUrl=${encodeURIComponent(pageUrl)}`,
        { method: 'GET', credentials: 'same-origin' },
      );
      if (!res.ok) return { count: 0, lastReportId: null };
      const body = (await res.json()) as { count: number; lastReportId: string | null };
      return body;
    } catch {
      return { count: 0, lastReportId: null };
    }
  }, []);

  const submitReport = useCallback(
    async (input: ReportSubmitInput): Promise<ReportSubmitResult> => {
      const ctxData = captureContext();
      const meta: ReportSubmitMeta = {
        title: input.values.title,
        description: input.values.description,
        steps: input.values.steps?.trim() ? input.values.steps : undefined,
        severity: input.values.severity,
        pageUrl: ctxData.pageUrl,
        userAgent: ctxData.userAgent,
        recentActions: ctxData.recentActions,
        consoleErrors: ctxData.consoleErrors,
      };

      const form = new FormData();
      form.append('meta', JSON.stringify(meta));
      let totalBytes = 0;
      if (input.screenshot) {
        totalBytes += input.screenshot.size;
        form.append('screenshot', input.screenshot, 'screenshot.png');
      }
      if (input.video) {
        totalBytes += input.video.size;
        form.append('video', input.video, 'recording.webm');
      }
      if (totalBytes > MAX_BYTES) {
        return { ok: false, code: 'too_large' };
      }

      try {
        const csrf = getCsrfToken();
        const res = await fetch('/api/bug-reports/submit', {
          method: 'POST',
          credentials: 'same-origin',
          headers: csrf ? { 'x-csrf-token': csrf } : {},
          body: form,
        });
        if (res.ok) {
          const data = (await res.json()) as { id: string; jobId: string };
          return { ok: true, id: data.id, jobId: data.jobId };
        }
        if (res.status === 413) return { ok: false, code: 'too_large' };
        if (res.status === 429) return { ok: false, code: 'rate_limited' };
        return { ok: false, code: 'generic' };
      } catch (err) {
        return { ok: false, code: 'network', message: err instanceof Error ? err.message : 'fetch_failed' };
      }
    },
    [captureContext],
  );

  return { user, isOnline, captureContext, checkRecent, submitReport };
}
