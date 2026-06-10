// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { useKeyboardShortcuts } from '../useKeyboardShortcuts';

describe('useKeyboardShortcuts', () => {
  const handlers = {
    onQuickSearch: vi.fn(),
    onSave: vi.fn(),
    onEscape: vi.fn(),
    onConfirm: vi.fn(),
    onNewKey: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('calls onQuickSearch on Cmd+K', () => {
    renderHook(() => useKeyboardShortcuts(handlers));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
    expect(handlers.onQuickSearch).toHaveBeenCalledTimes(1);
  });

  it('calls onNewKey on Cmd+Shift+N', () => {
    renderHook(() => useKeyboardShortcuts(handlers));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', metaKey: true, shiftKey: true }));
    expect(handlers.onNewKey).toHaveBeenCalledTimes(1);
  });

  it('calls onSave on Cmd+S', () => {
    renderHook(() => useKeyboardShortcuts(handlers));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true }));
    expect(handlers.onSave).toHaveBeenCalledTimes(1);
  });

  it('calls onEscape on Escape', () => {
    renderHook(() => useKeyboardShortcuts(handlers));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(handlers.onEscape).toHaveBeenCalledTimes(1);
  });

  it('calls onConfirm on Cmd+Enter', () => {
    renderHook(() => useKeyboardShortcuts(handlers));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true }));
    expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
  });
});
