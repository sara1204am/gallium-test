// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentProps } from 'react';
import enMessages from '../../../../../messages/en.json';
import TemplatesTable from './TemplatesTable';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

type Rows = ComponentProps<typeof TemplatesTable>['templates'];

afterEach(() => cleanup());

function renderTable(templates: Rows) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <TemplatesTable templates={templates} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe('TemplatesTable empty state (#4 / phase 1A)', () => {
  it('shows an actionable empty state with both CTAs when there are no templates', () => {
    renderTable([]);
    expect(screen.getByText('No templates yet')).toBeInTheDocument();
    // Primary CTA — create a template (NewTemplateButton)
    expect(screen.getByRole('button', { name: 'New template' })).toBeInTheDocument();
    // Secondary CTA — guided wizard
    expect(screen.getByRole('button', { name: 'Use wizard' })).toBeInTheDocument();
  });

  it('renders the table (not the empty state) when templates exist', () => {
    renderTable([
      {
        id: 't1', name: 'Demo', slug: 'demo', version: '1', category: null,
        isPublished: false, lifecycleStatus: 'draft', createdAt: new Date('2026-01-01'), versions: [],
      },
    ]);
    expect(screen.queryByText('No templates yet')).not.toBeInTheDocument();
    expect(screen.getByText('Demo')).toBeInTheDocument();
  });
});
