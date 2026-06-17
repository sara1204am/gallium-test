// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { LintResult } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { LintPanel } from './LintPanel';

const RESULT: LintResult = {
  errorCount: 1,
  warningCount: 1,
  issues: [
    { severity: 'error', code: 'element-out-of-page', message: 'x', pageId: 'p2', pageNumber: 2, elementId: 'e1' },
    { severity: 'warning', code: 'empty-table', message: 'x', elementId: 'e2' },
  ],
};

afterEach(() => cleanup());

function renderPanel(onSelect = vi.fn(), onClose = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <LintPanel result={RESULT} onSelectIssue={onSelect} onClose={onClose} />
    </NextIntlClientProvider>,
  );
  return { onSelect, onClose };
}

describe('LintPanel (#3 / phase 2B)', () => {
  it('renders a localized message per issue, with page interpolation', () => {
    renderPanel();
    expect(screen.getByText('Element is outside page 2')).toBeInTheDocument();
    expect(screen.getByText('Table has no columns configured')).toBeInTheDocument();
  });

  it('shows error and warning counts', () => {
    renderPanel();
    expect(screen.getByText(/Errors/)).toBeInTheDocument();
    expect(screen.getByText(/Warnings/)).toBeInTheDocument();
  });

  it('calls onSelectIssue with the clicked issue', async () => {
    const { onSelect } = renderPanel();
    await userEvent.click(screen.getByText('Element is outside page 2'));
    expect(onSelect).toHaveBeenCalledWith(RESULT.issues[0]);
  });

  it('calls onClose from the close button', async () => {
    const { onClose } = renderPanel();
    await userEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalled();
  });
});
