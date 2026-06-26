// @vitest-environment jsdom
//
// Form Engine — PreviewDrawer RTL test.
//
// Asserts the three preview modes render distinctly and the Regenerate button
// changes the seed (visible as the trailing hex in the header). We mount the
// drawer visible from the start so the Sidebar's portaled body is in the DOM.

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import {
  cleanup,
  render,
  screen,
  within,
  type RenderResult,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider } from '@/context/ToastContext';
import enMessages from '../../../../messages/en.json';
import { PreviewDrawer } from './PreviewDrawer';
import type { FieldElement } from '@ga10/shared';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderIt(ui: ReactElement): RenderResult {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ToastProvider>{children}</ToastProvider>
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

const SCHEMA: FieldElement[] = [
  {
    type: 'text',
    key: 'full_name',
    label: 'Full name',
    uid: 'aaaaaaaa',
    validators: { required: true },
  },
  {
    type: 'number',
    key: 'age',
    label: 'Age',
    uid: 'bbbbbbbb',
  },
  {
    type: 'radio',
    key: 'pref',
    label: 'Preference',
    uid: 'cccccccc',
    options: [
      { value: 'a', label: 'Option A' },
      { value: 'b', label: 'Option B' },
    ],
  },
];

describe('PreviewDrawer', () => {
  it('renders the header with title, device switcher and a close button', () => {
    renderIt(
      <PreviewDrawer
        visible
        onHide={() => {}}
        schema={SCHEMA}
        catalogs={{}}
      />,
    );
    expect(screen.getByText('Live preview')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Close' }),
    ).toBeInTheDocument();
  });

  it('starts in Form mode with sample values pre-filled (text input has a value)', async () => {
    renderIt(
      <PreviewDrawer
        visible
        onHide={() => {}}
        schema={SCHEMA}
        catalogs={{}}
      />,
    );
    // The renderer mounts a text input for `full_name` with a sample value.
    const input = (await screen.findByLabelText(/Full name/i)) as HTMLInputElement;
    expect(input.value.length).toBeGreaterThan(0);
  });

  it('switches to Data mode and shows a key/value/type table', async () => {
    renderIt(
      <PreviewDrawer
        visible
        onHide={() => {}}
        schema={SCHEMA}
        catalogs={{}}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Data/ }));
    // Column header for the data table.
    expect(await screen.findByText('Key')).toBeInTheDocument();
    expect(screen.getByText('Value')).toBeInTheDocument();
    expect(screen.getByText('Type')).toBeInTheDocument();
    // The "Full name" row is in the table.
    expect(screen.getByText('Full name')).toBeInTheDocument();
  });

  it('switches to JSON mode and renders a pretty-printed JSON block + Copy button', async () => {
    renderIt(
      <PreviewDrawer
        visible
        onHide={() => {}}
        schema={SCHEMA}
        catalogs={{}}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /JSON/ }));
    // The JSON code block contains the field name as a quoted key.
    const code = await screen.findByText(/"full_name"/);
    expect(code).toBeInTheDocument();
    expect(within(document.body).getByRole('button', { name: 'Copy' })).toBeInTheDocument();
  });

  it('regenerate changes the visible seed', async () => {
    renderIt(
      <PreviewDrawer
        visible
        onHide={() => {}}
        schema={SCHEMA}
        catalogs={{}}
      />,
    );
    const user = userEvent.setup();
    const seedBefore = screen.getByTitle('seed').textContent ?? '';
    // The Regenerate button.
    await user.click(screen.getByRole('button', { name: /Regenerate/ }));
    // The seed text changes (Date.now() advances).
    await new Promise((r) => setTimeout(r, 5));
    const seedAfter = screen.getByTitle('seed').textContent ?? '';
    // Different seed = different last 6 hex chars (with overwhelming
    // probability — Date.now() resolution is 1 ms).
    expect(seedAfter).not.toBe(seedBefore);
  });
});
