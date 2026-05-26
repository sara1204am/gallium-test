// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DocsModal } from '../shell/DocsModal';
import { renderWithProviders } from './test-utils';

describe('DocsModal', () => {
  it('does not render anything when closed', () => {
    renderWithProviders(
      <DocsModal open={false} topic="gettingStarted" onClose={() => {}} />,
    );
    // The Dialog is unmounted while closed → no heading present.
    expect(screen.queryByText('Getting started')).not.toBeInTheDocument();
  });

  it('renders the gettingStarted article with its heading and a known section', () => {
    renderWithProviders(
      <DocsModal open topic="gettingStarted" onClose={() => {}} />,
    );
    // Header title.
    expect(screen.getByText('Getting started')).toBeInTheDocument();
    // A known H3 section from the gettingStarted article body.
    expect(
      screen.getByRole('heading', {
        name: '1. Upload a document or start from a template',
      }),
    ).toBeInTheDocument();
  });

  it('renders the expressions article with the operator chips', () => {
    renderWithProviders(
      <DocsModal open topic="expressions" onClose={() => {}} />,
    );
    expect(
      screen.getByRole('heading', { name: 'Field references' }),
    ).toBeInTheDocument();
    // Operator chips are rendered as <code>.
    expect(screen.getByText('selected()')).toBeInTheDocument();
  });

  it('calls onClose when Escape is pressed', async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <DocsModal open topic="catalogs" onClose={onClose} />,
    );
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});
