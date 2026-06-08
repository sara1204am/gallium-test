// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, it, expect, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { FormField } from '@ga10/shared';
import enMessages from '../../../messages/en.json';

// Isolate the renderer from IndexedDB-backed hooks (Dexie isn't available in
// jsdom). Both hooks are exercised by their own integration paths elsewhere.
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

// The renderer chrome keys (submit button, draft banner) now live in the
// consolidated `en.json`, so the provider can use it directly.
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

describe('Ga10FormsRenderer', () => {
  it('renders a text field with its (pre-translated) label', () => {
    const fields: FormField[] = [{ name: 'firstName', type: 'text', label: 'First name' }];
    wrap(<Ga10FormsRenderer fields={fields} onSubmit={vi.fn()} />);
    expect(screen.getByText('First name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
  });

  it('marks a required field and blocks submit until it is filled', async () => {
    const onSubmit = vi.fn();
    const fields: FormField[] = [
      { name: 'email', type: 'email', label: 'Email', required: true },
    ];
    wrap(<Ga10FormsRenderer fields={fields} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(onSubmit).not.toHaveBeenCalled());
  });

  it('submits valid values via buildResponseSchema (client validation)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const fields: FormField[] = [{ name: 'firstName', type: 'text', label: 'First name' }];
    wrap(<Ga10FormsRenderer fields={fields} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Abel' } });
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Abel' }));
  });

  it('renders a section heading as display-only chrome', () => {
    const fields: FormField[] = [
      { name: '__section_0', type: 'section', label: 'Contact details' },
      { name: 'phone', type: 'phone', label: 'Phone' },
    ];
    wrap(<Ga10FormsRenderer fields={fields} onSubmit={vi.fn()} />);
    expect(screen.getByText('Contact details')).toBeInTheDocument();
  });

  it('renders read-only values in view mode', () => {
    const fields: FormField[] = [{ name: 'firstName', type: 'text', label: 'First name' }];
    wrap(
      <Ga10FormsRenderer
        fields={fields}
        onSubmit={vi.fn()}
        mode="view"
        values={{ firstName: 'Abel' }}
      />,
    );
    expect(screen.getByText('First name')).toBeInTheDocument();
    expect(screen.getByText('Abel')).toBeInTheDocument();
    // No interactive submit button in view mode.
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
  });

  it('applies Style tab cosmetics to the rendered label (weight + color + icon)', () => {
    const fields: FormField[] = [
      {
        name: 'firstName',
        type: 'text',
        label: 'First name',
        style: { labelWeight: 'bold', labelColor: 'accent', labelIcon: 'user' },
      },
    ];
    wrap(<Ga10FormsRenderer fields={fields} onSubmit={vi.fn()} />);
    const labelEl = screen.getByText('First name');
    expect(labelEl).toBeInTheDocument();
    // The label uses the inline `font-weight: 700` (bold).
    expect((labelEl as HTMLElement).style.fontWeight).toBe('700');
    // The labelIcon renders an `<i class="pi pi-user form-field-label-icon">`.
    const icon = labelEl.querySelector('i.form-field-label-icon');
    expect(icon).not.toBeNull();
    expect(icon?.className).toContain('pi-user');
  });

  it('uppercases the label when labelCase=upper', () => {
    const fields: FormField[] = [
      {
        name: 'firstName',
        type: 'text',
        label: 'First name',
        style: { labelCase: 'upper' },
      },
    ];
    wrap(<Ga10FormsRenderer fields={fields} onSubmit={vi.fn()} />);
    const labelEl = screen.getByText('First name');
    expect((labelEl as HTMLElement).style.textTransform).toBe('uppercase');
  });
});
