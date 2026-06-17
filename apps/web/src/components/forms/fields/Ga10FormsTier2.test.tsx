// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, it, expect, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { FormNode } from '@ga10/shared';
import enMessages from '../../../../messages/en.json';

vi.mock('@/hooks/useFormAutosave', () => ({ useFormAutosave: () => ({ hasDraft: false, restoreDraft: vi.fn(), clearDraft: vi.fn(), dismissDraft: vi.fn() }) }));
vi.mock('@/hooks/useAIAutoSuggest', () => ({ useAIAutoSuggest: () => ({ loading: false, error: null, fetchSuggestions: vi.fn(), recordSelection: vi.fn() }) }));
// Leaflet needs a real DOM/canvas — stub it so the map field mounts in jsdom.
vi.mock('leaflet', () => {
  const marker = { addTo: () => marker, on: () => marker, getLatLng: () => ({ lat: 0, lng: 0 }), setLatLng: () => marker };
  const map = { setView: () => map, on: () => map, remove: () => {} };
  return { map: () => map, tileLayer: () => ({ addTo: () => ({}) }), icon: () => ({}), marker: () => marker };
});

import { Ga10Form } from '../Ga10Form';

afterEach(() => cleanup());
function wrap(ui: ReactElement) {
  function W({ children }: { children: ReactNode }) {
    return <NextIntlClientProvider locale="en" messages={enMessages}>{children}</NextIntlClientProvider>;
  }
  return render(ui, { wrapper: W });
}

const schema: FormNode[] = [
  { name: 'tTime', type: 'time', label: 'A time' },
  { name: 'tSlider', type: 'slider', label: 'A slider', ui: { min: 0, max: 10, step: 1 } },
  { name: 'tMask', type: 'masked-text', label: 'A mask', ui: { mask: '999-999' } },
  { name: 'tAuto', type: 'autocomplete', label: 'An autocomplete', options: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }] },
  { name: 'tSelIn', type: 'select-input', label: 'A cascading select', options: [{ value: 'x', label: 'Ex' }] },
  { name: 'tMap', type: 'map', label: 'A map' },
  { name: 'tMulti', type: 'multiple-upload', label: 'Multiple files' },
];

describe('Tier-2 field renderers — all render real controls (no "unsupported")', () => {
  it('renders every pulled-forward type without the unsupported placeholder', () => {
    wrap(<Ga10Form schema={schema} onSubmit={vi.fn()} />);
    // Labels present (the field rows rendered).
    for (const label of ['A time', 'A slider', 'A mask', 'An autocomplete', 'A cascading select', 'A map', 'Multiple files']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    // None of them fell back to the unsupported placeholder.
    expect(screen.queryByText(/not supported/i)).toBeNull();
    // Concrete controls exist.
    expect(document.querySelector('#form-tMask')).toBeInTheDocument(); // InputMask
    expect(document.querySelector('#form-tMap')).toBeInTheDocument(); // map wrapper
    expect(document.querySelector('.p-slider')).toBeInTheDocument(); // PrimeReact Slider
  });

  it('masked-text round-trips a typed value through RHF', async () => {
    function Host() {
      return (
        <Ga10Form
          schema={[{ name: 'mt', type: 'masked-text', label: 'Mask', ui: { mask: '99-99' } }]}
          onSubmit={vi.fn()}
        />
      );
    }
    wrap(<Host />);
    const input = document.querySelector('#form-mt') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '12-34' } });
    await waitFor(() => expect((document.querySelector('#form-mt') as HTMLInputElement).value).toContain('12'));
  });
});
