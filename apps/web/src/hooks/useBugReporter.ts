'use client';

import { useEffect } from 'react';
import { useBugReporterStore } from '@/store/bug-reporter.store';
import { useEventBufferStore } from '@/store/event-buffer.store';

export function useBugReporter() {
  const panelOpen = useBugReporterStore((s) => s.panelOpen);
  const setContextData = useBugReporterStore((s) => s.setContextData);
  const prefillData = useBugReporterStore((s) => s.prefillData);
  const setFormData = useBugReporterStore((s) => s.setFormData);

  useEffect(() => {
    if (!panelOpen) return;

    setContextData({
      pageUrl: window.location.href,
      userAgent: navigator.userAgent,
      recentActions: useEventBufferStore.getState().getRecent(),
      consoleErrors: useEventBufferStore.getState().getConsoleErrors(),
    });

    if (prefillData) {
      setFormData(prefillData);
    }
  }, [panelOpen, setContextData, prefillData, setFormData]);
}
