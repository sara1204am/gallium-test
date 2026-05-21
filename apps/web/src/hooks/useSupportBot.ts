'use client';

import { useCallback, useState } from 'react';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export interface QAAnswer {
  question: string;
  answer: string;
}

export type SupportBotStep =
  | 'closed'
  | 'describe'
  | 'clarifying'
  | 'screenshot'
  | 'video'
  | 'review'
  | 'submitting'
  | 'done'
  | 'error';

export interface SupportBotState {
  step: SupportBotStep;
  description: string;
  questions: string[];
  answers: QAAnswer[];
  screenshotBlob: Blob | null;
  annotatedBlob: Blob | null;
  videoBlob: Blob | null;
  jobId: string | null;
  error: string | null;
}

const INITIAL: SupportBotState = {
  step: 'closed',
  description: '',
  questions: [],
  answers: [],
  screenshotBlob: null,
  annotatedBlob: null,
  videoBlob: null,
  jobId: null,
  error: null,
};

interface UseSupportBotReturn {
  state: SupportBotState;
  open: () => void;
  close: () => void;
  setDescription: (d: string) => void;
  fetchClarifyingQuestions: () => Promise<void>;
  setAnswer: (questionIdx: number, answer: string) => void;
  nextStep: () => void;
  setScreenshotBlob: (blob: Blob | null) => void;
  setAnnotatedBlob: (blob: Blob | null) => void;
  setVideoBlob: (blob: Blob | null) => void;
  submit: (severity: 'low' | 'medium' | 'high') => Promise<void>;
}

export function useSupportBot(): UseSupportBotReturn {
  const [state, setState] = useState<SupportBotState>(INITIAL);

  const open = useCallback(() => setState({ ...INITIAL, step: 'describe' }), []);
  const close = useCallback(() => setState(INITIAL), []);

  const setDescription = useCallback((d: string) => setState((s) => ({ ...s, description: d })), []);

  const fetchClarifyingQuestions = useCallback(async () => {
    setState((s) => ({ ...s, step: 'clarifying', error: null }));
    try {
      const csrf = readCookie('zn45_csrf');
      const res = await fetch('/api/support-bot/clarify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        body: JSON.stringify({ description: state.description }),
      });

      if (!res.ok) {
        // On failure, use fallback questions so flow continues
        setState((s) => ({
          ...s,
          questions: [
            'What steps did you follow before this happened?',
            'What did you expect to see?',
            'Does this happen consistently?',
          ],
          answers: [],
        }));
        return;
      }

      const data = await res.json() as { questions: string[] };
      setState((s) => ({
        ...s,
        questions: data.questions,
        answers: data.questions.map((q) => ({ question: q, answer: '' })),
      }));
    } catch {
      setState((s) => ({
        ...s,
        questions: [
          'What steps did you follow before this happened?',
          'What did you expect to see?',
          'Does this happen consistently?',
        ],
        answers: [],
        error: null,
      }));
    }
  }, [state.description]);

  const setAnswer = useCallback((questionIdx: number, answer: string) => {
    setState((s) => {
      const answers = [...s.answers];
      if (!answers[questionIdx]) {
        answers[questionIdx] = { question: s.questions[questionIdx] ?? '', answer };
      } else {
        answers[questionIdx] = { ...answers[questionIdx], answer };
      }
      return { ...s, answers };
    });
  }, []);

  const nextStep = useCallback(() => {
    setState((s) => {
      const transitions: Partial<Record<SupportBotStep, SupportBotStep>> = {
        describe: 'clarifying',
        clarifying: 'screenshot',
        screenshot: 'video',
        video: 'review',
      };
      return { ...s, step: transitions[s.step] ?? s.step };
    });
  }, []);

  const setScreenshotBlob = useCallback((blob: Blob | null) =>
    setState((s) => ({ ...s, screenshotBlob: blob })), []);

  const setAnnotatedBlob = useCallback((blob: Blob | null) =>
    setState((s) => ({ ...s, annotatedBlob: blob })), []);

  const setVideoBlob = useCallback((blob: Blob | null) =>
    setState((s) => ({ ...s, videoBlob: blob })), []);

  const submit = useCallback(async (severity: 'low' | 'medium' | 'high') => {
    setState((s) => ({ ...s, step: 'submitting', error: null }));
    try {
      // GA10 Task 3 — attach the last 50 client tracking events from the
      // Task 1 event-buffer store. GA10 Bug Reporter AI — Task 2 also
      // snapshots the parallel `consoleErrors` buffer (≤20 entries).
      // Best-effort: any failure (import error, empty buffer, runtime
      // exception) yields `[]` so submit never breaks.
      let recentActions: unknown[] = [];
      let consoleErrors: unknown[] = [];
      try {
        const mod = await import('@/store/event-buffer.store');
        const store = mod.useEventBufferStore.getState();
        recentActions = store.getRecent();
        consoleErrors = store.getConsoleErrors();
      } catch {
        recentActions = [];
        consoleErrors = [];
      }

      const form = new FormData();
      const meta = {
        description: state.description,
        severity,
        pageUrl: typeof window !== 'undefined' ? window.location.href : '',
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        qaAnswers: state.answers.filter((a) => a.answer.trim().length > 0),
        recentActions,
        consoleErrors,
      };
      form.append('meta', JSON.stringify(meta));

      const attachmentBlob = state.annotatedBlob ?? state.screenshotBlob;
      if (attachmentBlob) form.append('screenshot', attachmentBlob, 'screenshot.png');
      if (state.videoBlob) form.append('video', state.videoBlob, 'recording.webm');

      const csrf = readCookie('zn45_csrf');
      const res = await fetch('/api/support-bot/submit', {
        method: 'POST',
        headers: { ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: form,
      });

      if (res.status === 413) {
        setState((s) => ({ ...s, step: 'error', error: 'payload_too_large' }));
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: { code?: string } };
        setState((s) => ({ ...s, step: 'error', error: body?.error?.code ?? 'internal' }));
        return;
      }

      const data = await res.json() as { jobId: string };
      setState((s) => ({ ...s, step: 'done', jobId: data.jobId }));
    } catch {
      setState((s) => ({ ...s, step: 'error', error: 'network_error' }));
    }
  }, [state]);

  return {
    state,
    open,
    close,
    setDescription,
    fetchClarifyingQuestions,
    setAnswer,
    nextStep,
    setScreenshotBlob,
    setAnnotatedBlob,
    setVideoBlob,
    submit,
  };
}
