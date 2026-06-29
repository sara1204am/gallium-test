// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateWidgetSpec } from './ai-heuristic';

declare global {
  interface Window {
    claude?: { complete?: (p: string) => Promise<string> | string };
  }
}

afterEach(() => {
  delete window.claude;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('generateWidgetSpec', () => {
  it('uses window.claude.complete when present and returns a normalized spec', async () => {
    window.claude = {
      complete: vi.fn().mockResolvedValue(
        JSON.stringify({ title: 'Hi', viz: 'bar', labels: ['a'], values: [1] }),
      ),
    };
    const spec = await generateWidgetSpec({ prompt: 'show me bars', viz: 'auto' });
    expect(window.claude.complete).toHaveBeenCalledOnce();
    expect(spec.title).toBe('Hi');
    expect(spec.viz).toBe('bar');
  });

  it('forces the requested viz onto the model output', async () => {
    window.claude = {
      complete: vi.fn().mockResolvedValue(JSON.stringify({ title: 'X', viz: 'bar' })),
    };
    const spec = await generateWidgetSpec({ prompt: 'pie please', viz: 'pie' });
    expect(spec.viz).toBe('pie');
  });

  it('falls back to the heuristic when the model output is invalid JSON', async () => {
    vi.useFakeTimers();
    window.claude = { complete: vi.fn().mockResolvedValue('not json at all') };
    const p = generateWidgetSpec({ prompt: 'beneficiaries by office', viz: 'bar' });
    await vi.runAllTimersAsync();
    const spec = await p;
    expect(spec.viz).toBe('bar');
    expect(typeof spec.title).toBe('string');
  });

  it('falls back to the heuristic when no bridge is present', async () => {
    vi.useFakeTimers();
    const p = generateWidgetSpec({ prompt: 'documents uploaded', viz: 'auto' });
    await vi.runAllTimersAsync();
    const spec = await p;
    expect(spec).toBeTruthy();
    expect(typeof spec.viz).toBe('string');
  });
});
