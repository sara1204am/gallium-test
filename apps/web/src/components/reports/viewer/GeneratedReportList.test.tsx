// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import enMessages from '../../../../messages/en.json';
import { GeneratedReportList } from './GeneratedReportList';

const ITEMS = [
  {
    id: 'r-signed', templateId: 't1', status: 'done', output: 'pdf', engine: 'backend',
    filePath: 'reports/r-signed.pdf', fileSize: 2048, hash: 'abcdef0123456789', signedAt: '2026-06-01T00:00:00Z',
    isLocal: false, createdAt: '2026-06-01T00:00:00Z', template: { name: 'Constancia', slug: 'constancia' },
  },
  {
    id: 'r-local', templateId: 't2', status: 'done', output: 'pdf', engine: 'frontend',
    filePath: null, fileSize: 1024, hash: 'fedcba9876543210', signedAt: null,
    isLocal: true, createdAt: '2026-06-02T00:00:00Z', template: { name: 'Ficha', slug: 'ficha' },
  },
];

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ items: ITEMS, nextCursor: undefined }),
  }));
});

function renderList(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('GeneratedReportList (P1-7 history display)', () => {
  it('shows the truncated sha256 hash for each report', async () => {
    renderList(<GeneratedReportList />);
    await waitFor(() => expect(screen.getByText('Constancia')).toBeInTheDocument());
    expect(screen.getByText('abcdef0123…')).toBeInTheDocument();
    expect(screen.getByText('fedcba9876…')).toBeInTheDocument();
  });

  it('shows a Signed / Unsigned badge from signedAt', async () => {
    renderList(<GeneratedReportList />);
    await waitFor(() => expect(screen.getByText('Constancia')).toBeInTheDocument());
    expect(screen.getByText('Signed')).toBeInTheDocument();
    expect(screen.getByText('Unsigned')).toBeInTheDocument();
  });

  it('renders a share action for every row', async () => {
    const { container } = renderList(<GeneratedReportList />);
    await waitFor(() => expect(screen.getByText('Constancia')).toBeInTheDocument());
    expect(container.querySelectorAll('.pi-share-alt')).toHaveLength(2);
  });

  it('renders a duplicate-params action when the handler is provided', async () => {
    const onDuplicateParams = vi.fn();
    const { container } = renderList(<GeneratedReportList onDuplicateParams={onDuplicateParams} />);
    await waitFor(() => expect(screen.getByText('Constancia')).toBeInTheDocument());
    expect(container.querySelectorAll('.pi-copy')).toHaveLength(2);
  });

  it('omits the duplicate action when no handler is provided', async () => {
    const { container } = renderList(<GeneratedReportList />);
    await waitFor(() => expect(screen.getByText('Constancia')).toBeInTheDocument());
    expect(container.querySelectorAll('.pi-copy')).toHaveLength(0);
  });
});
