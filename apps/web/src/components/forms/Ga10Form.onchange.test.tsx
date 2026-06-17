// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { useState, type ReactElement, type ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { FormField } from '@ga10/shared';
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

const schema: FormField[] = [{ name: 'firstName', type: 'text', label: 'First name' }];

// A consumer that passes an INLINE onChange which calls setState — the most
// common manual-path usage. This used to cause "Maximum update depth exceeded".
function Host() {
  const [live, setLive] = useState<Record<string, unknown>>({});
  return (
    <div>
      <div data-testid="mirror">{JSON.stringify(live)}</div>
      <Ga10Form schema={schema} onSubmit={vi.fn()} onChange={(v) => setLive(v)} />
    </div>
  );
}

describe('<Ga10Form onChange> — no infinite render loop with a stateful inline callback', () => {
  it('mounts and mirrors values without exceeding update depth', async () => {
    wrap(<Host />);
    expect(screen.getByText('First name')).toBeInTheDocument(); // would not render if it looped/crashed
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ada' } });
    await waitFor(() =>
      expect(screen.getByTestId('mirror').textContent).toContain('"firstName":"Ada"'),
    );
  });
});
