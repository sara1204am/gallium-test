// @vitest-environment jsdom
//
// Form Engine — Dashboard screen RTL test.
//
// Light render test: the project-overview + publish hooks are mocked (no
// network), so we assert the three blocks render the project data and the
// publish action wiring, including under `dir="rtl"`. Messages merge the real
// `en.json` with this screen's still-pending `_pending/dashboard.json` keys
// (they land in `en.json` only after `pnpm i18n:sync`).

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import {
  cleanup,
  render,
  screen,
  fireEvent,
  type RenderResult,
} from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import pendingDashboard from '../../../../messages/_pending/dashboard.json';

// ── Hook mocks ─────────────────────────────────────────────────────────────
const mutate = vi.fn();
const useProjectOverview = vi.fn();
const usePublishPackage = vi.fn(() => ({ mutate, isPending: false }));

vi.mock('../hooks/useFormEngine', () => ({
  useProjectOverview: () => useProjectOverview(),
  usePublishPackage: () => usePublishPackage(),
}));

// Import AFTER the mock is registered.
import { Dashboard } from './Dashboard';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// `_pending` keys are flat (`formEngine.dashboard.x`); next-intl expects a
// nested tree, so expand them under the existing `formEngine` namespace.
function buildMessages() {
  const dashboard: Record<string, string> = {};
  for (const [k, v] of Object.entries(pendingDashboard)) {
    dashboard[k.replace('formEngine.dashboard.', '')] = v as string;
  }
  return {
    ...enMessages,
    formEngine: {
      ...(enMessages as Record<string, unknown>).formEngine as object,
      dashboard,
    },
  };
}

function renderRtl(ui: ReactElement): RenderResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="ar" messages={buildMessages()}>
          <div dir="rtl">{children}</div>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

const PROJECT = {
  id: 'prj_1',
  name: 'Gallium Forms',
  code: 'gallium',
  description: '',
  languages: ['en', 'fr'],
  defaultLanguage: 'en',
  activeComponentId: 'cmp_1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: 0,
};

const COMPONENT = {
  id: 'cmp_1',
  projectId: 'prj_1',
  name: 'General',
  description: 'Default component bundled with the seed project.',
  icon: '',
  color: '',
  commonFields: [],
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: 0,
};

describe('Dashboard', () => {
  it('renders the project card, components, and publish card under RTL', () => {
    useProjectOverview.mockReturnValue({
      data: { project: PROJECT, components: [COMPONENT] },
      isLoading: false,
      isError: false,
    });

    const { container } = renderRtl(<Dashboard />);

    // Block A — project card with mono code chip + languages from the hook.
    expect(screen.getByText('Gallium Forms')).toBeInTheDocument();
    expect(screen.getByText('gallium')).toBeInTheDocument();
    // "en" appears as a language chip AND as the default-language definition.
    expect(screen.getAllByText('en').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('fr')).toBeInTheDocument();
    // Components count definition shows "1".
    expect(screen.getByText('1')).toBeInTheDocument();

    // Block B — a component link-card → workbench, with the Active pill + meta.
    expect(screen.getByText('General')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('No common fields')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /General/i });
    expect(link).toHaveAttribute(
      'href',
      '/admin/form-engine/workbench?component=cmp_1',
    );

    // Block C — publish button.
    expect(
      screen.getByRole('button', { name: /Publish to runtime/i }),
    ).toBeInTheDocument();

    // RTL: the screen renders inside a dir="rtl" subtree.
    expect(container.querySelector('[dir="rtl"]')).toBeInTheDocument();
  });

  it('calls the publish mutation when the button is clicked', () => {
    useProjectOverview.mockReturnValue({
      data: { project: PROJECT, components: [COMPONENT] },
      isLoading: false,
      isError: false,
    });

    renderRtl(<Dashboard />);
    fireEvent.click(
      screen.getByRole('button', { name: /Publish to runtime/i }),
    );
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it('shows a loading state while the overview is fetching', () => {
    useProjectOverview.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    });
    renderRtl(<Dashboard />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('shows an error state when the overview fails', () => {
    useProjectOverview.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    });
    renderRtl(<Dashboard />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
