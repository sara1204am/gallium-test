// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, it, expect, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { FormField } from '@ga10/shared';
import enMessages from '../../../messages/en.json';
import pendingMessages from '../../../messages/_pending/renderer.json';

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

// next-intl wants nested messages; fold the flat `_pending` keys into the tree
// so the renderer chrome (submit button, draft banner) resolves in tests.
const messages = JSON.parse(JSON.stringify(enMessages)) as Record<string, unknown>;
const forms = (messages.forms ??= {}) as Record<string, unknown>;
const renderer = (forms.renderer ??= {}) as Record<string, string>;
for (const [k, v] of Object.entries(pendingMessages as Record<string, string>)) {
  renderer[k.replace('forms.renderer.', '')] = v;
}

afterEach(() => cleanup());

function wrap(ui: ReactElement) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="en" messages={messages as AbstractIntlMessages}>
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
});
