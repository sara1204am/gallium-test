// @vitest-environment jsdom
//
// Form Engine — useFormEngine hooks: invalidation-side-effects test.
//
// Asserts the query-invalidation side effects that drive the toolbar feedback:
//   • R9.1 — `useAutosaveWorkbenchForm` invalidates the undo-status query on
//     settle so the Undo button enables once the autosave-driven undo-log
//     checkpoint is written server-side.
//   • R9.2 — `useSnapshotForm` invalidates BOTH the form-versions query AND
//     the workbench-form query so the toolbar `v{n}` pill refreshes after the
//     "Save version" mutation resolves.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

// ── API client mocks — no network ─────────────────────────────────────────────
const autosaveWorkbenchForm = vi.fn(
  async (_formId: string, _input: unknown): Promise<void> => undefined,
);
const snapshotForm = vi.fn(
  async (
    _formId: string,
    _input: unknown,
  ): Promise<{ ok: boolean; version: number }> => ({ ok: true, version: 1 }),
);

vi.mock('@/lib/api/form-engine', () => ({
  autosaveWorkbenchForm: (formId: string, input: unknown) =>
    autosaveWorkbenchForm(formId, input),
  snapshotForm: (formId: string, input: unknown) => snapshotForm(formId, input),
  // The other named exports are imported at module-eval time; stub them as
  // no-ops so the module loads cleanly.
  aiCatalogReview: vi.fn(),
  aiGenerateConstraintMessage: vi.fn(),
  aiGenerateExpression: vi.fn(),
  aiGenerateSchema: vi.fn(),
  aiImproveField: vi.fn(),
  aiAnalyze: vi.fn(),
  aiSuggestFields: vi.fn(),
  aiTranslateSchema: vi.fn(),
  aiTranslateText: vi.fn(),
  approveWorkbenchForm: vi.fn(),
  bulkDeleteWorkbenchForms: vi.fn(),
  createCatalog: vi.fn(),
  createComponent: vi.fn(),
  createService: vi.fn(),
  createTemplate: vi.fn(),
  createWorkbenchForm: vi.fn(),
  deleteCatalog: vi.fn(),
  deleteComponent: vi.fn(),
  deleteFile: vi.fn(),
  deleteService: vi.fn(),
  deleteWorkbenchForm: vi.fn(),
  getAICapabilities: vi.fn(),
  getCatalog: vi.fn(),
  getComponent: vi.fn(),
  getFileMeta: vi.fn(),
  getFormAnalytics: vi.fn(),
  getProjectOverview: vi.fn(),
  getService: vi.fn(),
  getServiceForms: vi.fn(),
  getUndoStatus: vi.fn(),
  getWorkbenchForm: vi.fn(),
  listCatalogs: vi.fn(),
  listComponents: vi.fn(),
  listFormVersions: vi.fn(),
  listServices: vi.fn(),
  listTemplates: vi.fn(),
  listWorkbenchForms: vi.fn(),
  publishPackage: vi.fn(),
  redoFormEdit: vi.fn(),
  resolveForm: vi.fn(),
  restoreFormVersion: vi.fn(),
  seedFromTemplate: vi.fn(),
  setServiceForms: vi.fn(),
  syncGeneralInfoForm: vi.fn(),
  undoFormEdit: vi.fn(),
  updateCatalog: vi.fn(),
  updateComponent: vi.fn(),
  updateService: vi.fn(),
  uploadFile: vi.fn(),
}));

import {
  formEngineKeys,
  useAutosaveWorkbenchForm,
  useSnapshotForm,
} from './useFormEngine';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function makeWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

describe('useAutosaveWorkbenchForm', () => {
  it('invalidates the undo-status query on settle so the Undo button refreshes (R9.1)', async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    const { result } = renderHook(() => useAutosaveWorkbenchForm(), {
      wrapper: makeWrapper(qc),
    });

    await act(async () => {
      await result.current.mutateAsync({
        formId: 'frm_1',
        input: { schema: [] },
      });
    });

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: formEngineKeys.undoStatus('frm_1'),
      });
    });
  });
});

describe('useSnapshotForm', () => {
  it('invalidates both the versions list AND the workbench-form query so the toolbar v{n} pill refreshes (R9.2)', async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    const { result } = renderHook(() => useSnapshotForm(), {
      wrapper: makeWrapper(qc),
    });

    await act(async () => {
      await result.current.mutateAsync({ formId: 'frm_1', input: {} });
    });

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: formEngineKeys.formVersions('frm_1'),
      });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: formEngineKeys.workbenchForm('frm_1'),
      });
    });
  });
});
