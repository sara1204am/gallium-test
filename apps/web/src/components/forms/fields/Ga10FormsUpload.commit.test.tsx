// @vitest-environment jsdom
// Regression for D-36 "BUG #7": a successful DMS upload must persist its
// `{ dmsId, url }` ref into the form value (previously it was reset to null,
// orphaning the file). Covers both the single image and multiple-upload fields.
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, describe, it, expect, vi } from 'vitest';
import { useState, type ReactElement, type ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { FormNode } from '@ga10/shared';

type FormValues = Record<string, unknown>;
import enMessages from '../../../../messages/en.json';

vi.mock('@/hooks/useFormAutosave', () => ({ useFormAutosave: () => ({ hasDraft: false, restoreDraft: vi.fn(), clearDraft: vi.fn(), dismissDraft: vi.fn() }) }));
vi.mock('@/hooks/useAIAutoSuggest', () => ({ useAIAutoSuggest: () => ({ loading: false, error: null, fetchSuggestions: vi.fn(), recordSelection: vi.fn() }) }));
vi.mock('@/lib/api/dms', () => ({
  uploadFile: vi.fn(async () => ({ id: 'dms-123' })),
  getDownload: vi.fn(async () => ({ url: 'http://minio.test/dms-123' })),
}));

import { Ga10Form } from '../Ga10Form';

beforeAll(() => {
  // jsdom lacks these; PrimeReact FileUpload calls createObjectURL on select.
  window.URL.createObjectURL = vi.fn(() => 'blob:mock');
  window.URL.revokeObjectURL = vi.fn();
});

afterEach(() => cleanup());
function wrap(ui: ReactElement) {
  function W({ children }: { children: ReactNode }) {
    return <NextIntlClientProvider locale="en" messages={enMessages}>{children}</NextIntlClientProvider>;
  }
  return render(ui, { wrapper: W });
}

function selectFile(testidInputName: string) {
  const input = document.querySelector(`input[type="file"]`) as HTMLInputElement;
  expect(input).toBeInTheDocument();
  const file = new File([new Uint8Array([1, 2, 3])], `${testidInputName}.png`, { type: 'image/png' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Upload fields retain the DMS ref after a successful upload (BUG #7)', () => {
  it('image (ui.upload=dms) commits { dmsId, url } and keeps it', async () => {
    const schema: FormNode[] = [{ name: 'avatar', type: 'image', label: 'Avatar', ui: { upload: 'dms' } }];
    function Host() {
      const [live, setLive] = useState<FormValues>({});
      return (
        <div>
          <div data-testid="live">{JSON.stringify(live)}</div>
          <Ga10Form schema={schema} onSubmit={vi.fn()} onChange={(v) => setLive(v)} />
        </div>
      );
    }
    wrap(<Host />);
    selectFile('avatar');
    await waitFor(() =>
      expect(screen.getByTestId('live').textContent).toContain('"dmsId":"dms-123"'),
    );
    // And it stays put (self-heal) — not reset to null.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByTestId('live').textContent).toContain('dms-123');
  });

  it('multiple-upload commits an array of refs', async () => {
    const schema: FormNode[] = [{ name: 'docs', type: 'multiple-upload', label: 'Docs' }];
    function Host() {
      const [live, setLive] = useState<FormValues>({});
      return (
        <div>
          <div data-testid="live">{JSON.stringify(live)}</div>
          <Ga10Form schema={schema} onSubmit={vi.fn()} onChange={(v) => setLive(v)} />
        </div>
      );
    }
    wrap(<Host />);
    selectFile('doc');
    await waitFor(() =>
      expect(screen.getByTestId('live').textContent).toContain('"dmsId":"dms-123"'),
    );
  });
});
