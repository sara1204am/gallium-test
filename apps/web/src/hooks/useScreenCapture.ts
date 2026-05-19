'use client';

import { useCallback, useRef, useState } from 'react';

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
}

const MAX_RECORDING_MS = 30_000;

export function useScreenCapture(): UseScreenCaptureReturn {
  const [recordingStatus, setRecordingStatus] = useState<ScreenCaptureStatus>('idle');
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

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

  const cleanupRecording = useCallback(() => {
    if (autoStopRef.current) clearTimeout(autoStopRef.current);
    streamRef.current?.getTracks().forEach((t) => {
      t.stop();
    });
    streamRef.current = null;
    mediaRecorderRef.current = null;
    chunksRef.current = [];
  }, []);

  const startScreenRecording = useCallback(async () => {
    cleanupRecording();
    setVideoBlob(null);
    setRecordingError(null);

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
        streamRef.current?.getTracks().forEach((t) => {
      t.stop();
    });
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        setVideoBlob(blob);
        setRecordingStatus('done');
      };

      // Stop recording when user stops sharing via browser UI
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      });

      mr.start(500);
      setRecordingStatus('recording');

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
  }, [cleanupRecording]);

  const stopScreenRecording = useCallback(() => {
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
  }, [cleanupRecording]);

  return {
    captureScreenshot,
    recordingStatus,
    startScreenRecording,
    stopScreenRecording,
    retakeRecording,
    videoBlob,
    recordingError,
  };
}
