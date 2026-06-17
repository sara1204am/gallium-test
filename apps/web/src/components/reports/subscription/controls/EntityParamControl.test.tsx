// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import enMessages from '../../../../../messages/en.json';
import { EntityParamControl } from './EntityParamControl';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function renderCtl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('EntityParamControl', () => {
  it('renders an input with the placeholder when no source resolves', () => {
    renderCtl(<EntityParamControl source={undefined} value="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText(/search/i)).toBeInTheDocument();
  });

  it('shows the selected value label on mount when provided', () => {
    renderCtl(<EntityParamControl source="beneficiary" value="abc" selectedLabel="María Gómez" onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('María Gómez')).toBeInTheDocument();
  });
});
