'use client';

import { useCallback, useRef, useState } from 'react';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export interface AnomalyWarning {
  field: string;
  message: string;
  severity: 'low' | 'medium' | 'high';
}

interface UseAnomalyDetectReturn {
  warnings: AnomalyWarning[];
  detecting: boolean;
  detect: (entityType: string, fields: Record<string, unknown>, language?: string) => void;
  clear: () => void;
}

// Debounce delay — keeps the total round-trip well under the 2s budget.
const DEBOUNCE_MS = 600;

export function useAnomalyDetect(): UseAnomalyDetectReturn {
  const [warnings, setWarnings] = useState<AnomalyWarning[]>([]);
  const [detecting, setDetecting] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const detect = useCallback((
    entityType: string,
    fields: Record<string, unknown>,
    language?: string,
  ) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      setDetecting(true);
      try {
        const res = await fetch('/api/ai/anomaly-detect', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(readCookie('zn45_csrf') ? { 'x-csrf-token': readCookie('zn45_csrf')! } : {}),
          },
          body: JSON.stringify({ entityType, fields, ...(language ? { language } : {}) }),
        });
        if (!res.ok) return;
        const data = await res.json() as { warnings?: AnomalyWarning[] };
        setWarnings(data.warnings ?? []);
      } catch {
        // Non-blocking: detection failure must never interrupt the user flow
      } finally {
        setDetecting(false);
      }
    }, DEBOUNCE_MS);
  }, []);

  const clear = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setWarnings([]);
  }, []);

  return { warnings, detecting, detect, clear };
}
