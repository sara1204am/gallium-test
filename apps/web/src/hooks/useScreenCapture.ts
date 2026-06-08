'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const MIN_RECORDING_MS = 5000;
const MAX_RECORDING_MS = 30_000;
const FRAME_RATE = 15;
const VIDEO_MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export type ScreenCaptureRecordingState = 'idle' | 'recording' | 'stopped';

export type ScreenCaptureError =
  | { kind: 'permission'; message: string }
  | { kind: 'generic'; message: string }
  | { kind: 'too_short'; message: string };

interface UseScreenCapture {
  startScreenshot: () => Promise<Blob | null>;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<Blob | null>;
  cancelRecording: () => void;
  recordingState: ScreenCaptureRecordingState;
  elapsedMs: number;
  error: ScreenCaptureError | null;
  clearError: () => void;
}

function pickVideoMime(): string | undefined {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return undefined;
  return VIDEO_MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
}

export function useScreenCapture(): UseScreenCapture {
  const [recordingState, setRecordingState] = useState<ScreenCaptureRecordingState>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<ScreenCaptureError | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resolveStopRef = useRef<((b: Blob | null) => void) | null>(null);

  const cleanup = useCallback(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (autoStopRef.current) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) t.stop();
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const clearError = useCallback(() => setError(null), []);

  const startScreenshot = useCallback(async (): Promise<Blob | null> => {
    try {
      const html2canvas = (await import('html2canvas-pro')).default;
      const scale = Math.min(window.devicePixelRatio ?? 1, 2);
      // Skip the bug-reporter panel and any portals it owns (Sidebar mask,
      // Dialog masks, Toasts, ConfirmDialog) so the captured image shows the
      // underlying app, not the wizard itself.
      const canvas = await html2canvas(document.body, {
        scale,
        logging: false,
        useCORS: true,
        allowTaint: true,
        ignoreElements: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          if (el.classList.contains('bug-reporter-panel')) return true;
          if (el.classList.contains('bug-reporter-fab')) return true;
          if (el.closest('.bug-reporter-panel')) return true;
          if (el.closest('.p-sidebar-mask')) return true;
          if (el.closest('.p-dialog-mask')) return true;
          if (el.closest('.p-toast')) return true;
          if (el.closest('.p-confirm-popup')) return true;
          // Next.js dev overlay
          if (el.tagName === 'NEXTJS-PORTAL') return true;
          return false;
        },
      });
      return await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png', 0.9),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'screenshot_failed';
      setError({ kind: 'generic', message });
      return null;
    }
  }, []);

  const startRecording = useCallback(async (): Promise<void> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setError({ kind: 'generic', message: 'getDisplayMedia_unsupported' });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: FRAME_RATE },
        audio: false,
      });
      streamRef.current = stream;
      const mime = pickVideoMime();
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: chunksRef.current[0]?.type ?? 'video/webm' });
        if (resolveStopRef.current) {
          resolveStopRef.current(blob);
          resolveStopRef.current = null;
        }
        cleanup();
        setRecordingState('stopped');
      };
      recorder.start(500);
      startedAtRef.current = Date.now();
      setRecordingState('recording');
      setElapsedMs(0);
      tickRef.current = setInterval(() => {
        setElapsedMs(Date.now() - startedAtRef.current);
      }, 250);
      autoStopRef.current = setTimeout(() => {
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      }, MAX_RECORDING_MS);

      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown';
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setError({ kind: 'permission', message });
      } else {
        setError({ kind: 'generic', message });
      }
      cleanup();
    }
  }, [cleanup]);

  const stopRecording = useCallback(async (): Promise<Blob | null> => {
    const elapsed = Date.now() - startedAtRef.current;
    if (elapsed < MIN_RECORDING_MS) {
      setError({ kind: 'too_short', message: 'recording_too_short' });
      return null;
    }
    if (!recorderRef.current || recorderRef.current.state === 'inactive') return null;
    return new Promise<Blob | null>((resolve) => {
      resolveStopRef.current = resolve;
      recorderRef.current?.stop();
    });
  }, []);

  const cancelRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.onstop = () => {
        cleanup();
        setRecordingState('idle');
        chunksRef.current = [];
      };
      recorderRef.current.stop();
      return;
    }
    cleanup();
    setRecordingState('idle');
  }, [cleanup]);

  return {
    startScreenshot,
    startRecording,
    stopRecording,
    cancelRecording,
    recordingState,
    elapsedMs,
    error,
    clearError,
  };
}
