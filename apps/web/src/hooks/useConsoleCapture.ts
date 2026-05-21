'use client';

// GA10 Bug Reporter AI — Task 2.
//
// Subscribes to the three primary client error channels and pushes a
// trimmed entry into the `event-buffer.store` `consoleErrors` slice:
//   - `window.error` (uncaught synchronous exceptions)
//   - `window.unhandledrejection` (uncaught promise rejections)
//   - `console.error(...)` (explicit application logs)
//
// On unmount the originals are restored, so the hook is safe to mount in
// HMR contexts (Next.js Fast Refresh) without leaking patches.
//
// Errors that look like they originated in a browser extension or in
// next.js / pino framework internals are filtered out — these tend to be
// noise that doesn't help reproduce a user-reported bug.
import { useEffect } from 'react';
import { useEventBufferStore, type ConsoleErrorType } from '@/store/event-buffer.store';

const EXTENSION_PREFIXES = [
  'chrome-extension://',
  'moz-extension://',
  'safari-web-extension://',
  'edge-extension://',
];

// Best-effort framework noise filter. The hits are matched against the
// concatenated `(filename, stack)` string so any framework frame in the
// stack disqualifies the entry.
const FRAMEWORK_HINTS = [
  'next/dist/',
  'pino/',
  '/node_modules/next/',
  'webpack-internal:///./node_modules/next/',
];

const MAX_MESSAGE_CHARS = 500;
const MAX_STACK_LINES = 3;

function shouldSkip(source: string | undefined, stack: string | undefined): boolean {
  const hay = `${source ?? ''}\n${stack ?? ''}`;
  if (EXTENSION_PREFIXES.some((p) => hay.includes(p))) return true;
  if (FRAMEWORK_HINTS.some((p) => hay.includes(p))) return true;
  return false;
}

function trimStack(stack: string | undefined): string {
  if (!stack) return '';
  return stack.split('\n').slice(0, MAX_STACK_LINES).join('\n');
}

function trimMessage(value: unknown): string {
  const s = typeof value === 'string' ? value : safeStringify(value);
  return s.length > MAX_MESSAGE_CHARS ? `${s.slice(0, MAX_MESSAGE_CHARS)}…` : s;
}

function safeStringify(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (value instanceof Error) return value.message;
  try {
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  } catch {
    return String(value);
  }
}

function push(type: ConsoleErrorType, message: string, stack: string): void {
  useEventBufferStore.getState().addConsoleError({
    type,
    message,
    stack,
    timestamp: Date.now(),
  });
}

export function useConsoleCapture(): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const origError = console.error;

    const onError = (ev: ErrorEvent) => {
      const stack = ev.error instanceof Error ? ev.error.stack : undefined;
      if (shouldSkip(ev.filename, stack)) return;
      push('js-error', trimMessage(ev.message || ev.error), trimStack(stack));
    };

    const onRejection = (ev: PromiseRejectionEvent) => {
      const reason = ev.reason;
      const stack = reason instanceof Error ? reason.stack : undefined;
      if (shouldSkip(undefined, stack)) return;
      const message = reason instanceof Error ? reason.message : safeStringify(reason);
      push('unhandled-promise', trimMessage(message), trimStack(stack));
    };

    console.error = (...args: unknown[]) => {
      try {
        const first = args[0];
        const stack = first instanceof Error ? first.stack : undefined;
        if (!shouldSkip(undefined, stack)) {
          const message = first instanceof Error
            ? first.message
            : args.map((a) => safeStringify(a)).join(' ');
          push('console-error', trimMessage(message), trimStack(stack));
        }
      } catch {
        // never let the patch throw — original `console.error` must still run
      }
      origError.apply(console, args);
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);

    return () => {
      console.error = origError;
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
}
