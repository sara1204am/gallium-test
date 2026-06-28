// FreshdeskAdapter posts a multipart ticket to the Freshdesk REST API. We mock
// global fetch and assert the call shape (URL, Basic auth, multipart body) plus
// the success mapping and error path.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FreshdeskAdapter } from './freshdesk';
import type { HelpdeskTicketInput } from './types';

const fetchMock = vi.fn();
const callArgs = (i = 0): [string, RequestInit] =>
  fetchMock.mock.calls[i] as unknown as [string, RequestInit];

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const ticket = (over: Partial<HelpdeskTicketInput> = {}): HelpdeskTicketInput => ({
  subject: 'Broken page',
  description: 'It crashed',
  severity: 'high',
  ...over,
});

function okResponse(id: number) {
  return { ok: true, status: 201, json: async () => ({ id }), text: async () => '' };
}

describe('FreshdeskAdapter.submit', () => {
  it('POSTs to the tickets endpoint with Basic auth derived from apiKey:X', async () => {
    fetchMock.mockResolvedValue(okResponse(99));
    const adapter = new FreshdeskAdapter('secret', 'acme');
    await adapter.submit(ticket());

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = callArgs();
    expect(url).toBe('https://acme.freshdesk.com/api/v2/tickets');
    expect(init.method).toBe('POST');
    const expectedAuth = Buffer.from('secret:X').toString('base64');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${expectedAuth}`);
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get('subject')).toBe('Broken page');
    expect(form.get('priority')).toBe('3'); // high → 3
    expect(form.get('source')).toBe('2');
  });

  it('returns the external id and a deep-link URL on success', async () => {
    fetchMock.mockResolvedValue(okResponse(42));
    const adapter = new FreshdeskAdapter('k', 'acme');
    const result = await adapter.submit(ticket({ severity: 'low' }));
    expect(result).toEqual({
      externalId: 42,
      url: 'https://acme.freshdesk.com/helpdesk/tickets/42',
    });
  });

  it('attaches files as multipart entries', async () => {
    fetchMock.mockResolvedValue(okResponse(1));
    const adapter = new FreshdeskAdapter('k', 'acme');
    await adapter.submit(
      ticket({ attachments: [{ name: 'log.txt', buffer: Buffer.from('hi'), mime: 'text/plain' }] }),
    );
    const form = callArgs()[1].body as FormData;
    expect(form.getAll('attachments[]')).toHaveLength(1);
  });

  it('throws with status + truncated body when the API errors', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 422, text: async () => 'validation failed' });
    const adapter = new FreshdeskAdapter('k', 'acme');
    await expect(adapter.submit(ticket())).rejects.toThrow('Freshdesk API error 422: validation failed');
  });
});
