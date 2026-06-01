// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { ParameterDef } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { ParamControl } from './ParamControl';

afterEach(() => { cleanup(); });
const p = (over: Partial<ParameterDef>): ParameterDef => ({ name: 'x', type: 'string', ...over });

function renderCtl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('ParamControl', () => {
  it('renders a text input for a plain string param', () => {
    renderCtl(<ParamControl param={p({ type: 'string', default: 'hint' })} value="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText('hint')).toBeInTheDocument();
  });

  it('renders the date control (mode toggle) for a date param', () => {
    renderCtl(<ParamControl param={p({ type: 'date' })} value="" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /dynamic/i })).toBeInTheDocument();
  });

  it('renders the entity search for widget=entity', () => {
    renderCtl(<ParamControl param={p({ widget: 'entity', source: 'beneficiary' })} value="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText(/search/i)).toBeInTheDocument();
  });
});
