// Zustand store: rolling circular buffer of the most recent 50 client events.
//
// Used by `usePageTracking` to record `page.view` / `form.submit` /
// `action.click` events for in-flight flushing AND by future surfaces
// (Task 3 — local dev panel / system-status widget) that need to read the
// last N events without touching the server.
//
// PII is stripped at `addEvent` time so anything that ends up in the buffer
// is already sanitised; the server-side handler strips again as defense in
// depth.
//
// GA10 Bug Reporter AI — Task 2 adds a parallel `consoleErrors` slice
// (cap 20) populated by `useConsoleCapture`. The bug-reporter submission
// snapshots both slices into the request payload.
import { create } from 'zustand';
import { stripPII, type ClientTrackingEvent } from '@ga10/shared';

const MAX_BUFFER = 50;
const MAX_CONSOLE_ERRORS = 20;

export type ConsoleErrorType = 'js-error' | 'unhandled-promise' | 'console-error';

export interface ConsoleErrorEntry {
  type: ConsoleErrorType;
  message: string;
  stack: string;
  timestamp: number;
}

interface EventBufferState {
  events: ClientTrackingEvent[];
  consoleErrors: ConsoleErrorEntry[];
  addEvent: (event: ClientTrackingEvent) => void;
  addConsoleError: (entry: ConsoleErrorEntry) => void;
  getRecent: () => ClientTrackingEvent[];
  getConsoleErrors: () => ConsoleErrorEntry[];
  clear: () => void;
}

export const useEventBufferStore = create<EventBufferState>()((set, get) => ({
  events: [],
  consoleErrors: [],
  addEvent: (event) => {
    const sanitised: ClientTrackingEvent = {
      ...event,
      metadata: stripPII(event.metadata),
    };
    set((state) => {
      const next = state.events.slice();
      if (next.length >= MAX_BUFFER) next.shift();
      next.push(sanitised);
      return { events: next };
    });
  },
  addConsoleError: (entry) => {
    set((state) => {
      const next = state.consoleErrors.slice();
      if (next.length >= MAX_CONSOLE_ERRORS) next.shift();
      next.push(entry);
      return { consoleErrors: next };
    });
  },
  getRecent: () => get().events.slice(),
  getConsoleErrors: () => get().consoleErrors.slice(),
  clear: () => set({ events: [], consoleErrors: [] }),
}));
