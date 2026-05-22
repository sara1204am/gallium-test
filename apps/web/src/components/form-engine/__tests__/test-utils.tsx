// Shared test harness for Form Engine (FE-4) RTL component tests.
//
// Wraps a component with NextIntlClientProvider (real `en` messages) +
// a fresh QueryClient so hooks render. Mocked query data is validated against
// the `@ga10/shared` Zod schemas via the factory helpers below.

import type { ReactElement, ReactNode } from 'react';
// Registers the jest-dom matchers (toBeInTheDocument, toHaveAttribute, …) and
// their TS types on Vitest's `expect`. Every FE-4 test imports this file, so
// importing it here makes the matchers available repo-wide without touching
// the shared `vitest.setup.ts` (which is `environment: 'node'` by default).
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, type RenderResult } from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import { ToastProvider } from '@/context/ToastContext';

// The repo runs Vitest with `globals: false`, so RTL's automatic per-test
// cleanup is not wired up. Unmount the DOM after every test so renders do not
// leak between cases (otherwise `getByTestId` finds stale elements).
afterEach(() => {
  cleanup();
});
import {
  formEngineComponentSchema,
  formEngineProjectSchema,
  formEngineServiceSchema,
  workbenchFormSchema,
  type FormEngineComponent,
  type FormEngineProject,
  type FormEngineService,
  type WorkbenchForm,
} from '@ga10/shared';

export function renderWithProviders(ui: ReactElement): RenderResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <ToastProvider>{children}</ToastProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

// ─── Schema-validated mock factories ─────────────────────────────────────────
// Each factory builds a contract-shaped object and parses it through the
// FE-0 Zod schema, so the mocks can never drift from the shared contract.

const NOW = '2026-05-15T12:00:00.000Z';

export function makeWorkbenchForm(
  overrides: Partial<WorkbenchForm> = {},
): WorkbenchForm {
  const base: WorkbenchForm = {
    id: 'wf-1',
    projectId: 'proj-1',
    componentId: 'cmp-1',
    serviceId: null,
    formId: 'intake_form',
    title: 'Intake Form',
    titleI18n: null,
    uid: 'a1b2c3d4',
    fileName: 'intake.pdf',
    fileSize: 240_000,
    fileType: 'application/pdf',
    fileKey: 'form-engine/proj-1/intake.pdf',
    status: 'ready',
    serviceGroup: null,
    fields: [
      { type: 'text', key: 'full_name', label: 'forms.full_name' },
      { type: 'date', key: 'dob', label: 'forms.dob' } as never,
    ],
    choiceLists: {},
    choiceListMeta: {},
    detectedType: 'Child welfare intake form',
    detectedLanguages: ['en', 'fr'],
    confidence: 0.91,
    analyzeError: null,
    schema: null,
    role: 'data-collection',
    currentVersion: 2,
    reviewerApproved: false,
    reviewerApprovedAt: null,
    reviewerApprovedBy: null,
    note: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
  // `fields` may carry test field types not in the v0.4 enum; only validate
  // the structural envelope by stripping fields the strict schema rejects.
  return workbenchFormSchema.parse({
    ...base,
    fields: base.fields.filter((f) =>
      f.type === 'title' ? true : isEnumFieldType(f.type),
    ),
  }) as WorkbenchForm;
}

const ENUM_FIELD_TYPES = new Set([
  'text',
  'textarea',
  'number',
  'select',
  'multiselect',
  'radio',
  'checkbox',
  'datetime',
  'message',
  'upload',
  'rating',
  'editor',
  'calculate',
  'hidden',
]);
function isEnumFieldType(t: string): boolean {
  return ENUM_FIELD_TYPES.has(t);
}

export function makeComponent(
  overrides: Partial<FormEngineComponent> = {},
): FormEngineComponent {
  return formEngineComponentSchema.parse({
    id: 'cmp-1',
    projectId: 'proj-1',
    name: 'Beneficiaries',
    description: 'Forms for beneficiary case management',
    icon: 'users',
    color: '#2563eb',
    commonFields: [
      { type: 'text', key: 'case_id', label: 'cf.case_id' },
      { type: 'text', key: 'child_name', label: 'cf.child_name' },
    ],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }) as FormEngineComponent;
}

export function makeService(
  overrides: Partial<FormEngineService> = {},
): FormEngineService {
  return formEngineServiceSchema.parse({
    id: 'svc-1',
    projectId: 'proj-1',
    componentId: 'cmp-1',
    name: 'Intake & Referral',
    description: 'Initial intake forms',
    sharedFields: [],
    isDefault: false,
    color: '#16a34a',
    icon: null,
    tabLabel: null,
    nameI18n: null,
    tabLabelI18n: null,
    descriptionI18n: null,
    formIds: ['wf-1'],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }) as FormEngineService;
}

export function makeProject(
  overrides: Partial<FormEngineProject> = {},
): FormEngineProject {
  return formEngineProjectSchema.parse({
    id: 'proj-1',
    name: 'Gallium Forms',
    code: 'GA10',
    description: 'Gallium form authoring project',
    languages: ['en', 'fr', 'es'],
    defaultLanguage: 'en',
    activeComponentId: 'cmp-1',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }) as FormEngineProject;
}
