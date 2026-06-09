// @vitest-environment jsdom
import { describe, expect, it, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useRef } from 'react';
import type { Toast } from 'primereact/toast';
import { ToastProvider, useToast } from './ToastContext';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function withToast(node: ReactNode) {
  return render(<ToastProvider>{node}</ToastProvider>);
}

function CaptureRef({ onReady }: { onReady: (api: ReturnType<typeof useToast>, ref: Toast | null) => void }) {
  const api = useToast();
  const ref = useRef<Toast>(null);
  onReady(api, ref.current);
  return null;
}

describe('useToast', () => {
  it('throws when used outside a ToastProvider', () => {
    const capture = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Throwing() {
      useToast();
      return null;
    }
    expect(() => render(<Throwing />)).toThrow(/ToastProvider/);
    capture.mockRestore();
  });

  it('exposes success/error/info/warn/show APIs', () => {
    const seen = vi.fn();
    let api: ReturnType<typeof useToast> | null = null;
    function Capture() {
      api = useToast();
      seen();
      return null;
    }
    withToast(<Capture />);
    expect(api).not.toBeNull();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(typeof api!.success).toBe('function');
    expect(typeof api!.error).toBe('function');
    expect(typeof api!.info).toBe('function');
    expect(typeof api!.warn).toBe('function');
    expect(typeof api!.undo).toBe('function');
  });

  it('does not throw when invoking success() (covers the full show path)', () => {
    let api: ReturnType<typeof useToast> | null = null;
    function Capture() {
      api = useToast();
      return null;
    }
    withToast(<Capture />);
    expect(() => {
      act(() => {
        api!.success('Saved', 'detail');
        api!.error('Boom');
        api!.info('Heads up');
        api!.warn('Careful');
      });
    }).not.toThrow();
  });
});
