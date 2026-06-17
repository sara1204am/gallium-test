// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { RecognizedBlock } from '@ga10/shared';
import { DocumentPreviewOverlay } from './DocumentPreviewOverlay';

afterEach(() => cleanup());

const blocks: RecognizedBlock[] = [
  { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.4, h: 0.1 }, role: 'header', text: 'T', confidence: 0.9 },
  { id: 'b2', type: 'image', bbox: { x: 0.1, y: 0.4, w: 0.2, h: 0.1 }, role: 'body', confidence: 0.4 },
];

function mockRect(el: Element, w = 1000, h = 800) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, top: 0, left: 0, right: w, bottom: h, width: w, height: h, toJSON: () => ({}) } as DOMRect);
}

describe('DocumentPreviewOverlay', () => {
  it('renders the preview image and one box per block', () => {
    render(<DocumentPreviewOverlay previewImage="UFY=" blocks={blocks} selectedId={null} onSelect={vi.fn()} onSetBbox={vi.fn()} />);
    expect(screen.getByRole('img')).toHaveAttribute('src', expect.stringContaining('UFY='));
    expect(screen.getAllByTestId('bbox')).toHaveLength(2);
  });

  it('calls onSelect with the block id when a box is pressed', () => {
    const onSelect = vi.fn();
    render(<DocumentPreviewOverlay previewImage="x" blocks={blocks} selectedId={null} onSelect={onSelect} onSetBbox={vi.fn()} />);
    fireEvent.mouseDown(screen.getAllByTestId('bbox')[0]!);
    expect(onSelect).toHaveBeenCalledWith('b1');
  });

  it('resizes via the SE handle and commits a normalized bbox on mouseup', () => {
    const onSetBbox = vi.fn();
    const { container } = render(<DocumentPreviewOverlay previewImage="x" blocks={blocks} selectedId="b1" onSelect={vi.fn()} onSetBbox={onSetBbox} />);
    const root = container.querySelector('[data-testid="overlay-root"]')!;
    mockRect(root);
    const seHandle = screen.getByTestId('handle-se-b1');
    fireEvent.mouseDown(seHandle, { clientX: 500, clientY: 240 });
    fireEvent.mouseMove(window, { clientX: 600, clientY: 320 }); // +100px x (+0.1 w), +80px y (+0.1 h)
    fireEvent.mouseUp(window);
    const [, bbox] = vi.mocked(onSetBbox).mock.calls[0]! as [string, { x: number; y: number; w: number; h: number }];
    expect(bbox.x).toBeCloseTo(0.1, 2);
    expect(bbox.y).toBeCloseTo(0.1, 2);
    expect(bbox.w).toBeCloseTo(0.5, 2);
    expect(bbox.h).toBeCloseTo(0.2, 2);
  });
});
