// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { TweaksHost } from '../TweaksHost';

class ResizeObserverMock {
  observe() {}
  disconnect() {}
  unobserve() {}
}
global.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;

describe('TweaksHost', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders nothing when closed', () => {
    const { container } = render(<TweaksHost open={false} onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the panel when open', () => {
    render(<TweaksHost open={true} onClose={vi.fn()} />);
    expect(screen.getByText('Tweaks')).toBeInTheDocument();
    expect(screen.getByText('Brand')).toBeInTheDocument();
    expect(screen.getByText('Density & layout')).toBeInTheDocument();
  });
});
