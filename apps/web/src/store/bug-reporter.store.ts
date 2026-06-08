import { create } from 'zustand';
import type { BugReportSeverity } from '@ga10/shared';

export interface BugReporterPrefill {
  title?: string;
  description?: string;
  steps?: string;
  severity?: BugReportSeverity;
  pageUrl?: string;
}

interface BugReporterState {
  isOpen: boolean;
  currentStep: number;
  prefill: BugReporterPrefill | null;
  open: () => void;
  close: () => void;
  setPanelOpen: (open: boolean) => void;
  setCurrentStep: (step: number) => void;
  setPrefillData: (data: BugReporterPrefill) => void;
  clearPrefill: () => void;
}

export const useBugReporterStore = create<BugReporterState>()((set) => ({
  isOpen: false,
  currentStep: 0,
  prefill: null,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  setPanelOpen: (open) => set({ isOpen: open }),
  setCurrentStep: (step) => set({ currentStep: step }),
  setPrefillData: (data) => set({ prefill: data }),
  clearPrefill: () => set({ prefill: null }),
}));
