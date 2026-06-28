// getLangfuse is null-safe: it returns null unless both Langfuse keys are set,
// caches the client, and swallows constructor failures. We mock the SDK + logger
// and toggle process.env per test.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const LangfuseCtor = vi.fn();
vi.mock('langfuse', () => ({ Langfuse: LangfuseCtor }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const ORIGINAL = { ...process.env };

beforeEach(() => {
  vi.resetModules();
  LangfuseCtor.mockReset();
  delete process.env.LANGFUSE_PUBLIC_KEY;
  delete process.env.LANGFUSE_SECRET_KEY;
  delete process.env.LANGFUSE_HOST;
});
afterEach(() => {
  process.env = { ...ORIGINAL };
});

describe('getLangfuse', () => {
  it('returns null when keys are not set', async () => {
    const { getLangfuse } = await import('./langfuse');
    expect(getLangfuse()).toBeNull();
    expect(LangfuseCtor).not.toHaveBeenCalled();
  });

  it('constructs and caches the client when both keys are present', async () => {
    process.env.LANGFUSE_PUBLIC_KEY = 'pk';
    process.env.LANGFUSE_SECRET_KEY = 'sk';
    const instance = { flush: vi.fn() };
    LangfuseCtor.mockReturnValue(instance);
    const { getLangfuse } = await import('./langfuse');

    const first = getLangfuse();
    const second = getLangfuse();
    expect(first).toBe(instance);
    expect(second).toBe(instance);
    expect(LangfuseCtor).toHaveBeenCalledOnce();
    expect(LangfuseCtor).toHaveBeenCalledWith(
      expect.objectContaining({ publicKey: 'pk', secretKey: 'sk', baseUrl: 'http://localhost:3010' }),
    );
  });

  it('honors LANGFUSE_HOST for the baseUrl', async () => {
    process.env.LANGFUSE_PUBLIC_KEY = 'pk';
    process.env.LANGFUSE_SECRET_KEY = 'sk';
    process.env.LANGFUSE_HOST = 'https://lf.example';
    LangfuseCtor.mockReturnValue({});
    const { getLangfuse } = await import('./langfuse');
    getLangfuse();
    expect(LangfuseCtor).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: 'https://lf.example' }),
    );
  });

  it('returns null and does not throw when the constructor fails', async () => {
    process.env.LANGFUSE_PUBLIC_KEY = 'pk';
    process.env.LANGFUSE_SECRET_KEY = 'sk';
    LangfuseCtor.mockImplementation(() => {
      throw new Error('boom');
    });
    const { getLangfuse } = await import('./langfuse');
    expect(getLangfuse()).toBeNull();
  });
});
