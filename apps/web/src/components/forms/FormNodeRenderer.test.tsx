// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, it, expect, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { FormNode } from '@ga10/shared';
import enMessages from '../../../messages/en.json';

vi.mock('@/hooks/useFormAutosave', () => ({
  useFormAutosave: () => ({
    hasDraft: false,
    restoreDraft: vi.fn().mockResolvedValue(null),
    clearDraft: vi.fn().mockResolvedValue(undefined),
    dismissDraft: vi.fn(),
  }),
}));
vi.mock('@/hooks/useAIAutoSuggest', () => ({
  useAIAutoSuggest: () => ({
    loading: false,
    error: null,
    fetchSuggestions: vi.fn().mockResolvedValue([]),
    recordSelection: vi.fn().mockResolvedValue(undefined),
  }),
}));

import { Ga10FormsRenderer } from './Ga10FormsRenderer';

afterEach(() => cleanup());

function wrap(ui: ReactElement) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {children}
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

describe('recursive container rendering (R9)', () => {
  it('renders leaf fields nested in row / column / accordion / tabs', () => {
    const nodes: FormNode[] = [
      { type: 'row', fields: [{ name: 'a', type: 'text', label: 'Field A' }] },
      {
        type: 'column',
        columns: [
          { fields: [{ name: 'b', type: 'text', label: 'Field B' }] },
          { fields: [{ name: 'c', type: 'text', label: 'Field C' }] },
        ],
      },
      {
        type: 'accordion',
        items: [{ header: 'Section X', fields: [{ name: 'd', type: 'text', label: 'Field D' }] }],
      },
      {
        type: 'tabs',
        tabs: [{ key: 't1', header: 'Tab 1', fields: [{ name: 'e', type: 'text', label: 'Field E' }] }],
      },
    ];
    wrap(<Ga10FormsRenderer fields={nodes} onSubmit={vi.fn()} />);
    for (const label of ['Field A', 'Field B', 'Field C', 'Field D', 'Field E']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText('Section X')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Tab 1' })).toBeInTheDocument();
  });

  it('leaf fields register by name at any depth — submit collects a flat payload', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const nodes: FormNode[] = [
      {
        type: 'row',
        fields: [
          { name: 'first', type: 'text', label: 'First' },
          {
            type: 'column',
            columns: [{ fields: [{ name: 'deep', type: 'text', label: 'Deep' }] }],
          },
        ],
      },
    ];
    wrap(<Ga10FormsRenderer fields={nodes} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText('First'), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText('Deep'), { target: { value: 'Nested' } });
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ first: 'Ada', deep: 'Nested' }));
  });
});

describe('wizard rendering (R9)', () => {
  it('renders a stepper and advances through steps', () => {
    const nodes: FormNode[] = [
      {
        type: 'wizard',
        steps: [
          { key: 's1', label: 'Step One', fields: [{ name: 'a', type: 'text', label: 'In Step 1' }] },
          { key: 's2', label: 'Step Two', fields: [{ name: 'b', type: 'text', label: 'In Step 2' }] },
        ],
      },
    ];
    wrap(<Ga10FormsRenderer fields={nodes} onSubmit={vi.fn()} />);
    // Step 1 fields visible; step 2 not yet.
    expect(screen.getByText('In Step 1')).toBeInTheDocument();
    expect(screen.queryByText('In Step 2')).not.toBeInTheDocument();
    // Both step markers in the stepper.
    expect(screen.getByText('Step One')).toBeInTheDocument();
    expect(screen.getByText('Step Two')).toBeInTheDocument();
    // Advance.
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText('In Step 2')).toBeInTheDocument();
  });
});

describe('repeatable array rendering (R10)', () => {
  it('adds a row, captures values as an array of row objects on submit', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const nodes: FormNode[] = [
      {
        type: 'array',
        name: 'contacts',
        label: 'Contacts',
        fields: [{ name: 'email', type: 'email', label: 'Email' }],
      },
    ];
    wrap(<Ga10FormsRenderer fields={nodes} onSubmit={onSubmit} />);

    // No rows yet → no email input.
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    // Add a row.
    fireEvent.click(screen.getByRole('button', { name: /add/i }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.com' } });
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ contacts: [{ email: 'a@b.com' }] }),
    );
  });

  it('enforces minItems — empty array blocks submit', async () => {
    const onSubmit = vi.fn();
    const nodes: FormNode[] = [
      {
        type: 'array',
        name: 'contacts',
        minItems: 1,
        fields: [{ name: 'email', type: 'email', label: 'Email' }],
      },
    ];
    wrap(<Ga10FormsRenderer fields={nodes} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(onSubmit).not.toHaveBeenCalled());
  });

  it('removes a row', async () => {
    const nodes: FormNode[] = [
      { type: 'array', name: 'items', fields: [{ name: 'v', type: 'text', label: 'V' }] },
    ];
    wrap(<Ga10FormsRenderer fields={nodes} onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /add/i }));
    expect(screen.getByLabelText('V')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /remove item/i }));
    expect(screen.queryByLabelText('V')).not.toBeInTheDocument();
  });
});
