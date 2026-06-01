// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import enMessages from '../../../../../messages/en.json';
import { DYNAMIC_DATE_TOKENS, DateParamControl } from './DateParamControl';

afterEach(() => { cleanup(); });

function renderCtl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('DateParamControl', () => {
  it('exposes the dynamic date tokens', () => {
    expect(DYNAMIC_DATE_TOKENS).toContain('hoy');
    expect(DYNAMIC_DATE_TOKENS).toContain('inicio_mes_anterior');
    expect(DYNAMIC_DATE_TOKENS.length).toBe(8);
  });

  it('renders in dynamic mode by default when the value is a token', () => {
    renderCtl(<DateParamControl value="inicio_mes_actual" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /dynamic/i })).toBeInTheDocument();
  });
});
