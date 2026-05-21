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
import { create } from 'zustand';
import { stripPII, type ClientTrackingEvent } from '@ga10/shared';

const MAX_BUFFER = 50;

interface EventBufferState {
  events: ClientTrackingEvent[];
  addEvent: (event: ClientTrackingEvent) => void;
  getRecent: () => ClientTrackingEvent[];
  clear: () => void;
}

export const useEventBufferStore = create<EventBufferState>()((set, get) => ({
  events: [],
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
  getRecent: () => get().events.slice(),
  clear: () => set({ events: [] }),
}));
