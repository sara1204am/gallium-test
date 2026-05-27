'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseScreenCaptureReturn {
  screenshotBlob: Blob | null;
  captureScreenshot: () => Promise<Blob | null>;
  isCapturing: boolean;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  retakeRecording: () => void;
  isRecording: boolean;
  recordingElapsed: number;
  canStop: boolean;
  recordingBlob: Blob | null;
  recordingError: string | null;
  minDurationMs: number;
}

const MAX_RECORDING_MS = 30_000;
const MIN_RECORDING_MS = 5_000;
const TICK_MS = 100;

export function useScreenCapture(): UseScreenCaptureReturn {
  const [screenshotBlob, setScreenshotBlob] = useState<Blob | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingBlob, setRecordingBlob] = useState<Blob | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [recordingElapsed, setRecordingElapsed] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startTimeRef = useRef<number>(0);

  const captureScreenshot = useCallback(async (): Promise<Blob | null> => {
    setIsCapturing(true);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(document.body, {
        useCORS: true,
        allowTaint: false,
        logging: false,
        scale: Math.min(window.devicePixelRatio, 2),
      });
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png', 0.9),
      );
      if (blob) setScreenshotBlob(blob);
      return blob;
    } catch {
      return null;
    } finally {
      setIsCapturing(false);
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

  useEffect(() => {
    return () => {
      if (autoStopRef.current) clearTimeout(autoStopRef.current);
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, []);

  const startRecording = useCallback(async () => {
    cleanupRecording();
    setRecordingBlob(null);
    setRecordingError(null);
    setRecordingElapsed(0);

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
        setRecordingBlob(blob);
        setIsRecording(false);
      };

      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      });

      startTimeRef.current = Date.now();
      mr.start(500);
      setIsRecording(true);

      tickRef.current = setInterval(() => {
        setRecordingElapsed(Date.now() - startTimeRef.current);
      }, TICK_MS);

      autoStopRef.current = setTimeout(() => {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, MAX_RECORDING_MS);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'screen_capture_denied';
      setRecordingError(msg);
    }
  }, [cleanupRecording, stopTick]);

  const stopRecording = useCallback(() => {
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
    setRecordingBlob(null);
    setIsRecording(false);
    setRecordingError(null);
    setRecordingElapsed(0);
    startTimeRef.current = 0;
  }, [cleanupRecording]);

  return {
    screenshotBlob,
    captureScreenshot,
    isCapturing,
    startRecording,
    stopRecording,
    retakeRecording,
    isRecording,
    recordingElapsed,
    canStop: recordingElapsed >= MIN_RECORDING_MS,
    recordingBlob,
    recordingError,
    minDurationMs: MIN_RECORDING_MS,
  };
}
