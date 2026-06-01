// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DYNAMIC_DATE_OPTIONS, DateParamControl } from './DateParamControl';

afterEach(() => { cleanup(); });

describe('DateParamControl', () => {
  it('exposes the dynamic date options with human labels', () => {
    const tokens = DYNAMIC_DATE_OPTIONS.map((o) => o.value);
    expect(tokens).toContain('hoy');
    expect(tokens).toContain('inicio_mes_anterior');
    DYNAMIC_DATE_OPTIONS.forEach((o) => expect(o.label.length).toBeGreaterThan(0));
  });

  it('renders in dynamic mode by default when the value is a token', () => {
    render(<DateParamControl value="inicio_mes_actual" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /din[aá]mica/i })).toBeInTheDocument();
  });
});
