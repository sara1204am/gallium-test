// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { CanvasElement } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { ImageElement } from './ImageElement';

afterEach(() => cleanup());

function renderIntl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

function imgEl(props: Record<string, unknown>): CanvasElement {
  return { id: 'img1', type: 'image', x: 0, y: 0, w: 80, h: 60, locked: false, visible: true, props };
}

describe('ImageElement drop-upload (C-11)', () => {
  it('persists a dropped image via onUpdate (data URL) instead of only touching the DOM', async () => {
    const onUpdate = vi.fn();
    const { container } = renderIntl(<ImageElement element={imgEl({})} mode="design" onUpdate={onUpdate} />);

    const dropZone = container.firstChild as HTMLElement;
    const file = new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' });
    fireEvent.drop(dropZone, { dataTransfer: { files: [file] } });

    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    const patch = onUpdate.mock.calls[0]![0] as { props: { src: string } };
    expect(patch.props.src).toMatch(/^data:image\/png/);
  });

  it('ignores non-image drops', () => {
    const onUpdate = vi.fn();
    const { container } = renderIntl(<ImageElement element={imgEl({})} mode="design" onUpdate={onUpdate} />);
    const dropZone = container.firstChild as HTMLElement;
    const file = new File(['x'], 'notes.txt', { type: 'text/plain' });
    fireEvent.drop(dropZone, { dataTransfer: { files: [file] } });
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
