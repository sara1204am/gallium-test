// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import enMessages from '../../../../messages/en.json';

const generate = vi.fn();
import type { UseReportResult } from '@/hooks/use-report';
let mockResult: UseReportResult = { generate, status: 'done', progress: null, downloadUrl: 'blob:abc', error: null, generatedReportId: null };
vi.mock('@/hooks/use-report', () => ({ useReport: () => mockResult }));

import { ReportViewer } from './ReportViewer';

afterEach(() => { cleanup(); });
beforeEach(() => { generate.mockClear(); mockResult = { generate, status: 'done', progress: null, downloadUrl: 'blob:abc', error: null, generatedReportId: null }; });

function renderViewer(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('ReportViewer (C-8 inline mode)', () => {
  it('inline mode generates on mount with no trigger button', () => {
    mockResult = { generate, status: 'idle', progress: null, downloadUrl: null, error: null, generatedReportId: null };
    renderViewer(<ReportViewer templateId="t1" mode="inline" />);
    expect(generate).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('inline mode renders the report iframe directly when done', () => {
    const { container } = renderViewer(<ReportViewer templateId="t1" mode="inline" />);
    expect(container.querySelector('iframe')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('modal mode shows a trigger and does not generate until opened', () => {
    mockResult = { generate, status: 'idle', progress: null, downloadUrl: null, error: null, generatedReportId: null };
    renderViewer(<ReportViewer templateId="t1" mode="modal" />);
    expect(generate).not.toHaveBeenCalled();
    expect(screen.getByRole('button')).toBeInTheDocument();
  });
});
