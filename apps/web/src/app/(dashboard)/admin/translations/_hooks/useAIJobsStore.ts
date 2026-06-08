'use client';

/**
 * Zustand store tracking active AI jobs (BullMQ) so the toolbar can show a
 * persistent progress bar and the bell can route AI_JOB_DONE notifications
 * to the bulk-review modal.
 *
 * The store does NOT poll itself — the consumer hook `useAIJobsTracker`
 * runs the polling loop and updates progress here.
 */
import { create } from 'zustand';

export interface AIJobEntry {
  jobId: string;
  kind: string;
  label: string;
  progress: number;
  state: string;
  batchId: string | null;
  /** Optional callback fired once when the job transitions to `completed`. */
  onDone?: (batchId: string | null) => void;
}

interface AIJobsState {
  jobs: Record<string, AIJobEntry>;
  start: (entry: AIJobEntry) => void;
  update: (jobId: string, patch: Partial<AIJobEntry>) => void;
  finish: (jobId: string) => void;
  clear: () => void;
}

export const useAIJobsStore = create<AIJobsState>((set) => ({
  jobs: {},
  start: (entry) =>
    set((s) => ({ jobs: { ...s.jobs, [entry.jobId]: entry } })),
  update: (jobId, patch) =>
    set((s) => {
      const cur = s.jobs[jobId];
      if (!cur) return s;
      return { jobs: { ...s.jobs, [jobId]: { ...cur, ...patch } } };
    }),
  finish: (jobId) =>
    set((s) => {
      const next = { ...s.jobs };
      delete next[jobId];
      return { jobs: next };
    }),
  clear: () => set({ jobs: {} }),
}));

/** Convenience selector — array form for rendering. */
export function selectActiveJobs(s: AIJobsState): AIJobEntry[] {
  return Object.values(s.jobs);
}
