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

export interface ExtractedField {
  key: string;
  value: string;
  confidence: number;
}

export interface VoiceFillResult {
  transcript: string;
  extracted: ExtractedField[];
}

export type VoiceFillStatus =
  | 'idle'
  | 'recording'
  | 'uploading'
  | 'extracting'
  | 'done'
  | 'error';

export interface FieldSpec {
  key: string;
  label: string;
  type: string;
}

interface UseVoiceFillReturn {
  status: VoiceFillStatus;
  error: string | null;
  result: VoiceFillResult | null;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  reset: () => void;
  submit: (fields: FieldSpec[], language?: string) => Promise<VoiceFillResult | null>;
}

const MAX_RECORDING_MS = 10_000;

export function useVoiceFill(): UseVoiceFillReturn {
  const [status, setStatus] = useState<VoiceFillStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VoiceFillResult | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = useCallback(() => {
    if (autoStopRef.current) clearTimeout(autoStopRef.current);
    mediaRecorderRef.current?.stream.getTracks().forEach((t) => {
      t.stop();
    });
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    blobRef.current = null;
    setStatus('idle');
    setError(null);
    setResult(null);
  }, []);

  const startRecording = useCallback(async () => {
    reset();
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRecorderRef.current = mr;
      chunksRef.current = [];

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mr.onstop = () => {
        stream.getTracks().forEach((t) => {
          t.stop();
        });
        blobRef.current = new Blob(chunksRef.current, { type: 'audio/webm' });
        setStatus('done');
      };

      mr.start(200);
      setStatus('recording');

      // Auto-stop at 10s
      autoStopRef.current = setTimeout(() => {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, MAX_RECORDING_MS);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'mic_access_denied');
      setStatus('error');
    }
  }, [reset]);

  const stopRecording = useCallback(() => {
    if (autoStopRef.current) clearTimeout(autoStopRef.current);
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const submit = useCallback(async (
    fields: FieldSpec[],
    language?: string,
  ): Promise<VoiceFillResult | null> => {
    if (!blobRef.current) {
      setError('no_audio');
      return null;
    }

    setStatus('uploading');
    setError(null);

    try {
      const form = new FormData();
      form.append('audio', blobRef.current, 'recording.webm');
      form.append('fields', JSON.stringify(fields));
      if (language) form.append('language', language);

      setStatus('extracting');
      const res = await fetch('/api/ai/voice-fill', {
        method: 'POST',
        headers: { ...(readCookie('ga10_csrf') ? { 'x-csrf-token': readCookie('ga10_csrf')! } : {}) },
        body: form,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: { code?: string } };
        const code = body?.error?.code ?? 'internal';
        setError(code);
        setStatus('error');
        return null;
      }

      const data = await res.json() as VoiceFillResult;
      setResult(data);
      setStatus('done');
      return data;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'network_error');
      setStatus('error');
      return null;
    }
  }, []);

  return { status, error, result, startRecording, stopRecording, reset, submit };
}
