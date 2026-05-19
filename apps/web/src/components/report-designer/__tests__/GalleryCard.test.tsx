// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GalleryCard } from '../gallery';
import type { ReportDefinition } from '@/lib/api/report-definition';
import { makeCanvas, renderWithProviders } from './test-utils';

vi.mock('next/link', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

function makeDefinition(
  overrides: Partial<ReportDefinition> = {},
): ReportDefinition {
  return {
    id: 'rd-1',
    name: 'Beneficiary roster',
    description: 'A roster of beneficiaries.',
    queryKey: 'beneficiary-list',
    canvas: makeCanvas(),
    kind: 'report',
    tags: ['hr', 'roster'],
    thumbnail: null,
    status: 'draft',
    version: 2,
    createdBy: 'u-1',
    createdAt: '2026-05-15T12:00:00.000Z',
    updatedAt: 0,
    ...overrides,
  };
}

describe('GalleryCard', () => {
  it('renders a report card with name, status and tags', () => {
    renderWithProviders(<GalleryCard definition={makeDefinition()} />);
    expect(screen.getByText('Beneficiary roster')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByText('hr')).toBeInTheDocument();
    expect(screen.getByText('roster')).toBeInTheDocument();
  });

  it('shows the Published tag for a published report', () => {
    renderWithProviders(
      <GalleryCard definition={makeDefinition({ status: 'published' })} />,
    );
    expect(screen.getByText('Published')).toBeInTheDocument();
  });

  it('fires onDelete for a report card', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderWithProviders(
      <GalleryCard definition={makeDefinition()} onDelete={onDelete} />,
    );
    await user.click(
      screen.getByRole('button', { name: /delete this report/i }),
    );
    expect(onDelete).toHaveBeenCalledWith('rd-1');
  });

  it('shows "Use this template" and fires onUseTemplate for a template card', async () => {
    const user = userEvent.setup();
    const onUseTemplate = vi.fn();
    const template = makeDefinition({ id: 'tpl-1', kind: 'template' });
    renderWithProviders(
      <GalleryCard definition={template} onUseTemplate={onUseTemplate} />,
    );
    expect(screen.getByText('Template')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /use this template/i }),
    );
    expect(onUseTemplate).toHaveBeenCalledWith(template);
  });
});
