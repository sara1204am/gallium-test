/**
 * Coverage-gap tests for portal-assistant.service.ts. The existing test covers
 * the no-key error, direct reply, the get_pending_forms tool + history cap and
 * feedback. This file exercises the remaining tool executors (documents, events,
 * notifications, tickets) and the multi-tool-block branch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const messagesCreate = vi.fn();
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create: messagesCreate };
  },
}));

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    beneficiary: { findUnique: vi.fn() },
    beneficiary_form_assignment: { findMany: vi.fn() },
    dms: { findMany: vi.fn() },
    portal_calendar_event: { findMany: vi.fn() },
    portal_notification: { findMany: vi.fn() },
    portal_support_ticket: { findMany: vi.fn() },
  },
}));
vi.mock('@/server/prisma', () => ({ prisma: prismaMock }));

const createAssistantLog = vi.fn();
vi.mock('@/server/repositories/portal-assistant.repository', () => ({
  createAssistantLog: (...a: unknown[]) => createAssistantLog(...a),
  updateAssistantLogFeedback: vi.fn(),
}));

import { chat } from './portal-assistant.service';

const usage = { input_tokens: 10, output_tokens: 5 };

function toolTurn(blocks: Array<{ id: string; name: string }>) {
  return {
    stop_reason: 'tool_use',
    usage,
    content: blocks.map((b) => ({ type: 'tool_use', id: b.id, name: b.name, input: {} })),
  };
}
function textResponse(text = 'done') {
  return { stop_reason: 'end_turn', usage, content: [{ type: 'text', text }] };
}

/** Run a single tool and capture the JSON payload returned to the model. */
async function runTool(toolName: string): Promise<unknown> {
  messagesCreate
    .mockResolvedValueOnce(toolTurn([{ id: 't1', name: toolName }]))
    .mockResolvedValueOnce(textResponse());
  await chat('b1', 'q', []);
  const toolResult = messagesCreate.mock.calls[1]![0].messages.at(-1).content[0];
  return JSON.parse(toolResult.content);
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ANTHROPIC_API_KEY = 'test-key';
  prismaMock.beneficiary.findUnique.mockResolvedValue({ preferredLanguage: 'en' });
  createAssistantLog.mockResolvedValue({ id: 'log-1' });
});
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

describe('portal-assistant tool executors — all scoped to the JWT beneficiaryId', () => {
  it('get_recent_documents maps dms rows and scopes to model=beneficiary', async () => {
    prismaMock.dms.findMany.mockResolvedValue([
      { id: 'd1', name: 'Report.pdf', categoryCt: 'medical', createdAt: new Date('2026-01-01T00:00:00Z') },
    ]);
    const out = (await runTool('get_recent_documents')) as Array<Record<string, unknown>>;
    expect(out[0]).toMatchObject({ id: 'd1', name: 'Report.pdf', category: 'medical' });
    expect(prismaMock.dms.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { model: 'beneficiary', modelId: 'b1', softDelete: false } }),
    );
  });

  it('get_upcoming_events maps events with a 30-day window', async () => {
    prismaMock.portal_calendar_event.findMany.mockResolvedValue([
      { id: 'e1', title: 'Visit', startsAt: new Date('2026-02-01T09:00:00Z'), endsAt: null, location: 'Office' },
    ]);
    const out = (await runTool('get_upcoming_events')) as Array<Record<string, unknown>>;
    expect(out[0]).toMatchObject({ id: 'e1', title: 'Visit', endAt: null, location: 'Office' });
    const where = prismaMock.portal_calendar_event.findMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ beneficiaryId: 'b1', softDelete: false });
    expect(where.startsAt).toHaveProperty('gte');
  });

  it('get_notifications maps the read flag from readAt', async () => {
    prismaMock.portal_notification.findMany.mockResolvedValue([
      { id: 'n1', type: 'info', title: 'Hi', body: 'b', readAt: new Date(), createdAt: new Date('2026-01-01T00:00:00Z') },
      { id: 'n2', type: 'info', title: 'Yo', body: 'b', readAt: null, createdAt: new Date('2026-01-02T00:00:00Z') },
    ]);
    const out = (await runTool('get_notifications')) as Array<Record<string, unknown>>;
    expect(out[0]).toMatchObject({ id: 'n1', read: true });
    expect(out[1]).toMatchObject({ id: 'n2', read: false });
  });

  it('get_open_tickets filters to open-ish statuses', async () => {
    prismaMock.portal_support_ticket.findMany.mockResolvedValue([
      { id: 'k1', number: 7, subject: 'Help', status: 'OPEN', priority: 'high', createdAt: new Date('2026-01-01T00:00:00Z') },
    ]);
    const out = (await runTool('get_open_tickets')) as Array<Record<string, unknown>>;
    expect(out[0]).toMatchObject({ id: 'k1', number: 7, status: 'OPEN', priority: 'high' });
    expect(prismaMock.portal_support_ticket.findMany.mock.calls[0]![0].where).toMatchObject({
      beneficiaryId: 'b1',
      status: { in: ['OPEN', 'IN_PROGRESS', 'AWAITING_BENEFICIARY'] },
    });
  });
});

describe('portal-assistant agentic loop — multiple tool blocks in one turn', () => {
  it('executes every tool_use block and returns one tool_result per block', async () => {
    prismaMock.beneficiary_form_assignment.findMany.mockResolvedValue([]);
    prismaMock.portal_notification.findMany.mockResolvedValue([]);
    messagesCreate
      .mockResolvedValueOnce(toolTurn([
        { id: 't1', name: 'get_pending_forms' },
        { id: 't2', name: 'get_notifications' },
      ]))
      .mockResolvedValueOnce(textResponse('summary'));

    const res = await chat('b1', 'status?', []);
    expect(res.reply).toBe('summary');
    const toolResults = messagesCreate.mock.calls[1]![0].messages.at(-1).content;
    expect(toolResults).toHaveLength(2);
    expect(toolResults.map((t: { tool_use_id: string }) => t.tool_use_id)).toEqual(['t1', 't2']);
  });
});
