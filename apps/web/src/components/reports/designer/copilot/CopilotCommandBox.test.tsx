// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../../../messages/en.json';
import type { CanvasState } from '@ga10/shared';
import { CopilotCommandBox } from './CopilotCommandBox';

const SPEC = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [
    { id: 'p1b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 }, role: 'header', text: 'Hi', confidence: 1 },
  ] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};
const CANVAS: CanvasState = { schemaVersion: 1, pages: [{ id: 'page-1', size: 'A4', orientation: 'portrait', margins: { top: 36, right: 36, bottom: 36, left: 36 }, elements: [] }], selectedPageId: 'page-1', selectedElementIds: [] };

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (String(url).endsWith('/import-document')) return Promise.resolve({ ok: true, json: async () => ({ spec: SPEC, previewImage: 'UFY=', previewMimeType: 'image/png' }) });
    if (String(url).endsWith('/generate')) return Promise.resolve({ ok: true, json: async () => ({ canvasState: CANVAS }) });
    return Promise.resolve({ ok: true, json: async () => ({}) });
  }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function renderBox(onApply = vi.fn()) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <CopilotCommandBox canvasState={CANVAS} onApply={onApply} />
    </NextIntlClientProvider>,
  );
}

describe('CopilotCommandBox file import', () => {
  it('opens the review panel after a file is selected and analyzed', async () => {
    renderBox();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([new Uint8Array([1])], 'r.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText(enMessages.reports.docImport.reviewTitle)).toBeInTheDocument());
  });

  it('applies the generated canvas on Replace + Generate', async () => {
    const onApply = vi.fn();
    renderBox(onApply);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([1])], 'r.png', { type: 'image/png' })] } });
    await waitFor(() => screen.getByText(enMessages.reports.docImport.generate));
    fireEvent.click(screen.getByText(enMessages.reports.docImport.generate));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(CANVAS));
  });

  it('shows an attachment chip with the file name after picking', async () => {
    renderBox();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([1])], 'factura.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getByText('factura.png')).toBeInTheDocument());
  });

  it('surfaces a friendly error banner with retry when the import fails', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (String(url).endsWith('/import-document')) return Promise.resolve({ ok: false, status: 400, json: async () => ({ error: { code: 'invalid_file' } }) });
      return Promise.resolve({ ok: true, json: async () => ({}) });
    }));
    renderBox();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([1])], 'bad.txt', { type: 'text/plain' })] } });
    await waitFor(() => expect(screen.getByText(enMessages.reports.docImport.errUnsupportedType)).toBeInTheDocument());
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(enMessages.reports.docImport.retry)).toBeInTheDocument();
  });
});
