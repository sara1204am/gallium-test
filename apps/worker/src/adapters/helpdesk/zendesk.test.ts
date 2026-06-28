// ZendeskAdapter optionally uploads attachments (token-based) then creates a
// ticket. We mock global fetch and assert auth, priority mapping, upload→create
// sequencing, success mapping, and the error path.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ZendeskAdapter } from './zendesk';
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
  subject: 'Subj',
  description: 'Desc',
  severity: 'medium',
  ...over,
});

const expectedAuth = Buffer.from('agent@acme.com/token:tok').toString('base64');

describe('ZendeskAdapter.submit', () => {
  it('creates a ticket with Basic auth, mapped priority, and returns the id', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ ticket: { id: 555 } }),
      text: async () => '',
    });
    const adapter = new ZendeskAdapter('tok', 'acme', 'agent@acme.com');
    const result = await adapter.submit(ticket({ severity: 'high' }));

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = callArgs();
    expect(url).toBe('https://acme.zendesk.com/api/v2/tickets.json');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${expectedAuth}`);
    const body = JSON.parse(init.body as string);
    expect(body.ticket.priority).toBe('high'); // severity high → 3 → 'high'
    expect(body.ticket.subject).toBe('Subj');
    expect(result).toEqual({ externalId: 555 });
  });

  it('uploads attachments first and threads the upload token into the ticket', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ upload: { token: 'up-1' } }),
        text: async () => '',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ ticket: { id: 7 } }),
        text: async () => '',
      });
    const adapter = new ZendeskAdapter('tok', 'acme', 'agent@acme.com');
    await adapter.submit(
      ticket({ attachments: [{ name: 'a b.png', buffer: Buffer.from('x'), mime: 'image/png' }] }),
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const uploadUrl = callArgs(0)[0];
    expect(uploadUrl).toBe('https://acme.zendesk.com/api/v2/uploads.json?filename=a%20b.png');
    const ticketBody = JSON.parse(callArgs(1)[1].body as string);
    expect(ticketBody.ticket.comment.uploads).toEqual(['up-1']);
  });

  it('skips an attachment whose upload fails but still creates the ticket', async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}), text: async () => '' })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ ticket: { id: 8 } }),
        text: async () => '',
      });
    const adapter = new ZendeskAdapter('tok', 'acme', 'agent@acme.com');
    const result = await adapter.submit(
      ticket({ attachments: [{ name: 'f.png', buffer: Buffer.from('x'), mime: 'image/png' }] }),
    );
    const ticketBody = JSON.parse(callArgs(1)[1].body as string);
    expect(ticketBody.ticket.comment.uploads).toEqual([]);
    expect(result).toEqual({ externalId: 8 });
  });

  it('throws with status + truncated body when ticket creation errors', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, text: async () => 'unauthorized' });
    const adapter = new ZendeskAdapter('tok', 'acme', 'agent@acme.com');
    await expect(adapter.submit(ticket())).rejects.toThrow('Zendesk API error 401: unauthorized');
  });

  it('returns externalId 0 when the response lacks a ticket id', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 201, json: async () => ({}), text: async () => '' });
    const adapter = new ZendeskAdapter('tok', 'acme', 'agent@acme.com');
    expect(await adapter.submit(ticket())).toEqual({ externalId: 0 });
  });
});
