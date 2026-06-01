// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ParameterDef } from '@ga10/shared';
import { ParamControl } from './ParamControl';

afterEach(() => { cleanup(); });
const p = (over: Partial<ParameterDef>): ParameterDef => ({ name: 'x', type: 'string', ...over });

describe('ParamControl', () => {
  it('renders a text input for a plain string param', () => {
    render(<ParamControl param={p({ type: 'string', default: 'hint' })} value="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText('hint')).toBeInTheDocument();
  });

  it('renders the date control (Dinámica/Fija toggle) for a date param', () => {
    render(<ParamControl param={p({ type: 'date' })} value="" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /din[aá]mica/i })).toBeInTheDocument();
  });

  it('renders the entity search for widget=entity', () => {
    render(<ParamControl param={p({ widget: 'entity', source: 'beneficiary' })} value="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText(/buscar/i)).toBeInTheDocument();
  });
});
