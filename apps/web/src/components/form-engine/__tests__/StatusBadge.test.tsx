// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { StatusBadge } from '../ui/StatusBadge';
import { renderWithProviders } from './test-utils';

describe('StatusBadge', () => {
  it('renders the translated label for a lifecycle status', () => {
    renderWithProviders(<StatusBadge status="ready" />);
    expect(screen.getByText('Ready')).toBeInTheDocument();
  });

  it('applies the status modifier class', () => {
    const { container } = renderWithProviders(
      <StatusBadge status="approved" />,
    );
    const badge = container.querySelector('.fe-status-badge');
    expect(badge).toHaveClass('is-approved');
  });

  it('renders the color dot by default and hides it when asked', () => {
    const { container, rerender } = renderWithProviders(
      <StatusBadge status="analyzing" />,
    );
    expect(container.querySelector('.fe-status-dot')).toBeInTheDocument();

    rerender(<StatusBadge status="analyzing" hideDot />);
    expect(container.querySelector('.fe-status-dot')).not.toBeInTheDocument();
  });

  it('falls back to a neutral capitalised label for an unknown status', () => {
    const { container } = renderWithProviders(<StatusBadge status="archived" />);
    expect(screen.getByText('Archived')).toBeInTheDocument();
    // No status modifier → neutral default styling.
    const badge = container.querySelector('.fe-status-badge');
    expect(badge?.className.trim()).toBe('fe-status-badge');
  });

  it('translates the draft fallback status', () => {
    renderWithProviders(<StatusBadge status="draft" />);
    expect(screen.getByText('Draft')).toBeInTheDocument();
  });
});
