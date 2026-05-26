// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DocsModal } from '../shell/DocsModal';
import { renderWithProviders } from './test-utils';

describe('DocsModal', () => {
  beforeEach(() => {
    // jsdom does not implement IntersectionObserver — provide a stub.
    class IO {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      takeRecords = vi.fn(() => []);
      root = null;
      rootMargin = '';
      thresholds: number[] = [];
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).IntersectionObserver = IO as unknown as typeof IntersectionObserver;
  });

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

  it('renders a table of contents and scrolls to the target section when clicked', async () => {
    const scrollIntoView = vi.fn();
    // jsdom does not implement scrollIntoView.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window.HTMLElement.prototype as any).scrollIntoView = scrollIntoView;

    renderWithProviders(
      <DocsModal open topic="gettingStarted" onClose={() => {}} />,
    );

    const toc = screen.getByRole('navigation', { hidden: true });
    expect(toc).toBeInTheDocument();

    // The TOC lists section titles. Click the third step.
    const step3 = within(toc).getByRole('button', {
      name: /3\. Save a version/i,
    });
    await userEvent.click(step3);
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it('renders a Copy button on code blocks that writes to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    renderWithProviders(
      <DocsModal open topic="expressions" onClose={() => {}} />,
    );

    // Multiple code blocks render. Pick the first Copy button.
    const copyButtons = screen.getAllByRole('button', { name: /copy/i });
    expect(copyButtons.length).toBeGreaterThan(0);
    const firstCopy = copyButtons[0];
    if (!firstCopy) throw new Error('No copy button rendered');
    await userEvent.click(firstCopy);
    expect(writeText).toHaveBeenCalled();
  });
});
