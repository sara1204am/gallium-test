// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, it, expect, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { FormNode } from '@ga10/shared';
import enMessages from '../../../messages/en.json';

vi.mock('@/hooks/useFormAutosave', () => ({ useFormAutosave: () => ({ hasDraft: false, restoreDraft: vi.fn(), clearDraft: vi.fn(), dismissDraft: vi.fn() }) }));
vi.mock('@/hooks/useAIAutoSuggest', () => ({ useAIAutoSuggest: () => ({ loading: false, error: null, fetchSuggestions: vi.fn(), recordSelection: vi.fn() }) }));

import { Ga10Form } from './Ga10Form';

afterEach(() => cleanup());
function wrap(ui: ReactElement) {
  function W({ children }: { children: ReactNode }) {
    return <NextIntlClientProvider locale="en" messages={enMessages}>{children}</NextIntlClientProvider>;
  }
  return render(ui, { wrapper: W });
}

// A "switch" gate field (`gate`) and a target field (`secret`) shown only when
// `gate` is true via the canonical structured `showOn` model. This guards the
// runtime renderer actually evaluating `showOn` — a field gated purely by
// `showOn` must hide when its condition is false, not render unconditionally.
const schema: FormNode[] = [
  { name: 'gate', type: 'switch', label: 'Enable secret' },
  {
    name: 'secret',
    type: 'text',
    label: 'Secret field',
    showOn: { condition: { field: 'gate', operator: 'eq', value: true } },
  },
];

describe('<Ga10Form> — structured showOn gates field visibility at runtime', () => {
  it('hides the showOn field when the condition is false and reveals it when true', async () => {
    wrap(<Ga10Form schema={schema} onSubmit={vi.fn()} />);

    // gate defaults to falsy → secret hidden.
    expect(screen.getByText('Enable secret')).toBeInTheDocument();
    expect(screen.queryByText('Secret field')).not.toBeInTheDocument();

    // Flip the switch on → secret revealed.
    fireEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.getByText('Secret field')).toBeInTheDocument());

    // Flip it back off → secret hidden again.
    fireEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.queryByText('Secret field')).not.toBeInTheDocument());
  });
});
