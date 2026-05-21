'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type ScreenCaptureStatus = 'idle' | 'recording' | 'done' | 'error';

export interface UseScreenCaptureReturn {
  // Screenshot
  captureScreenshot: () => Promise<Blob | null>;
  // Screen recording
  recordingStatus: ScreenCaptureStatus;
  startScreenRecording: () => Promise<void>;
  stopScreenRecording: () => void;
  retakeRecording: () => void;
  videoBlob: Blob | null;
  recordingError: string | null;
  // GA10 Task 3 — minimum-duration gate (5s).
  elapsedMs: number;
  canStop: boolean;
  minDurationMs: number;
}

const MAX_RECORDING_MS = 30_000;
// GA10 Task 3 (reqs.md:2439-2497): screen recordings must be at least 5
// seconds. The UI countdown + Stop-button disabled state both use this.
const MIN_RECORDING_MS = 5_000;
const TICK_MS = 100;

export function useScreenCapture(): UseScreenCaptureReturn {
  const [recordingStatus, setRecordingStatus] = useState<ScreenCaptureStatus>('idle');
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startTimeRef = useRef<number>(0);

  const captureScreenshot = useCallback(async (): Promise<Blob | null> => {
    try {
      // Dynamic import so html2canvas is not in the initial bundle
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(document.body, {
        useCORS: true,
        allowTaint: false,
        logging: false,
        scale: Math.min(window.devicePixelRatio, 2),
      });
      return await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png', 0.9),
      );
    } catch {
      return null;
    }
  }, []);

  const stopTick = useCallback(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }, []);

  const cleanupRecording = useCallback(() => {
    if (autoStopRef.current) clearTimeout(autoStopRef.current);
    stopTick();
    streamRef.current?.getTracks().forEach((t) => {
      t.stop();
    });
    streamRef.current = null;
    mediaRecorderRef.current = null;
    chunksRef.current = [];
  }, [stopTick]);

  // Cleanup on unmount — interval/timeout leaks would log warnings in dev.
  useEffect(() => {
    return () => {
      if (autoStopRef.current) clearTimeout(autoStopRef.current);
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, []);

  const startScreenRecording = useCallback(async () => {
    cleanupRecording();
    setVideoBlob(null);
    setRecordingError(null);
    setElapsedMs(0);

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 15 },
        audio: false,
      });
      streamRef.current = stream;

      const mr = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
      mediaRecorderRef.current = mr;
      chunksRef.current = [];

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mr.onstop = () => {
        stopTick();
        streamRef.current?.getTracks().forEach((t) => {
          t.stop();
        });
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        setVideoBlob(blob);
        setRecordingStatus('done');
      };

      // Stop recording when user stops sharing via browser UI. We accept
      // the stop even if below MIN_RECORDING_MS — the user dismissed the
      // share dialog and we can't keep recording without their consent.
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      });

      startTimeRef.current = Date.now();
      mr.start(500);
      setRecordingStatus('recording');

      // Live countdown: update `elapsedMs` every 100ms so the UI can show a
      // "Stop available in Ns" hint and disable the Stop button under 5s.
      tickRef.current = setInterval(() => {
        setElapsedMs(Date.now() - startTimeRef.current);
      }, TICK_MS);

      autoStopRef.current = setTimeout(() => {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, MAX_RECORDING_MS);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'screen_capture_denied';
      setRecordingError(msg);
      setRecordingStatus('error');
    }
  }, [cleanupRecording, stopTick]);

  const stopScreenRecording = useCallback(() => {
    // GA10 Task 3 defense-in-depth: even if the UI button is somehow not
    // disabled, refuse to stop before MIN_RECORDING_MS — the spec calls
    // for a hard minimum so partial-second clips never reach the server.
    const elapsed = startTimeRef.current === 0 ? 0 : Date.now() - startTimeRef.current;
    if (mediaRecorderRef.current?.state === 'recording' && elapsed < MIN_RECORDING_MS) {
      return;
    }
    if (autoStopRef.current) clearTimeout(autoStopRef.current);
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const retakeRecording = useCallback(() => {
    cleanupRecording();
    setVideoBlob(null);
    setRecordingStatus('idle');
    setRecordingError(null);
    setElapsedMs(0);
    startTimeRef.current = 0;
  }, [cleanupRecording]);

  return {
    captureScreenshot,
    recordingStatus,
    startScreenRecording,
    stopScreenRecording,
    retakeRecording,
    videoBlob,
    recordingError,
    elapsedMs,
    canStop: elapsedMs >= MIN_RECORDING_MS,
    minDurationMs: MIN_RECORDING_MS,
  };
}
