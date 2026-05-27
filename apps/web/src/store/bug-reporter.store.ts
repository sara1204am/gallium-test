import { create } from 'zustand';

export interface BugReportDraft {
  title: string;
  description: string;
  steps: string;
  severity: string;
}

export interface BugReporterState {
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;

  currentStep: number;
  setCurrentStep: (step: number) => void;

  formData: BugReportDraft;
  setFormData: (data: Partial<BugReportDraft>) => void;
  resetFormData: () => void;

  screenshotBlob: Blob | null;
  setScreenshotBlob: (blob: Blob | null) => void;
  annotatedBlob: Blob | null;
  setAnnotatedBlob: (blob: Blob | null) => void;
  videoBlob: Blob | null;
  setVideoBlob: (blob: Blob | null) => void;

  isSubmitting: boolean;
  setIsSubmitting: (v: boolean) => void;
  submitError: string | null;
  setSubmitError: (e: string | null) => void;
  reportId: string | null;
  setReportId: (id: string | null) => void;

  isOnline: boolean;
  setIsOnline: (v: boolean) => void;

  contextData: {
    pageUrl: string;
    userAgent: string;
    recentActions: unknown[];
    consoleErrors: unknown[];
  };
  setContextData: (data: Partial<BugReporterState['contextData']>) => void;

  prefillData: Partial<BugReportDraft> | null;
  setPrefillData: (data: Partial<BugReportDraft> | null) => void;

  mediaSubStep: string;
  setMediaSubStep: (step: string) => void;
}

const DEFAULT_FORM: BugReportDraft = { title: '', description: '', steps: '', severity: '' };

export const useBugReporterStore = create<BugReporterState>()((set, _get) => ({
  panelOpen: false,
  setPanelOpen: (open) => set({ panelOpen: open }),

  currentStep: 0,
  setCurrentStep: (step) => set({ currentStep: step }),

  formData: { ...DEFAULT_FORM },
  setFormData: (data) => set((s) => ({ formData: { ...s.formData, ...data } })),
  resetFormData: () => set({ formData: { ...DEFAULT_FORM } }),

  screenshotBlob: null,
  setScreenshotBlob: (blob) => set({ screenshotBlob: blob }),
  annotatedBlob: null,
  setAnnotatedBlob: (blob) => set({ annotatedBlob: blob }),
  videoBlob: null,
  setVideoBlob: (blob) => set({ videoBlob: blob }),

  isSubmitting: false,
  setIsSubmitting: (v) => set({ isSubmitting: v }),
  submitError: null,
  setSubmitError: (e) => set({ submitError: e }),
  reportId: null,
  setReportId: (id) => set({ reportId: id }),

  isOnline: true,
  setIsOnline: (v) => set({ isOnline: v }),

  contextData: { pageUrl: '', userAgent: '', recentActions: [], consoleErrors: [] },
  setContextData: (data) => set((s) => ({ contextData: { ...s.contextData, ...data } })),

  prefillData: null,
  setPrefillData: (data) => set({ prefillData: data }),

  mediaSubStep: 'select',
  setMediaSubStep: (step) => set({ mediaSubStep: step }),
}));

export function getBugReporterState(): BugReporterState {
  return useBugReporterStore.getState();
}
