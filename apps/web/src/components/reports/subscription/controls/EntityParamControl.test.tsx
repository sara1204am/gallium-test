// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { EntityParamControl } from './EntityParamControl';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('EntityParamControl', () => {
  it('renders an input with the placeholder when no source resolves', () => {
    render(<EntityParamControl source={undefined} value="" onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText(/buscar/i)).toBeInTheDocument();
  });

  it('shows the selected value label on mount when provided', () => {
    render(<EntityParamControl source="beneficiary" value="abc" selectedLabel="María Gómez" onChange={vi.fn()} />);
    expect(screen.getByDisplayValue('María Gómez')).toBeInTheDocument();
  });
});
