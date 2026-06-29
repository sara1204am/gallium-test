import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────────────
// The Anthropic SDK default export is a class; mock it so `new Anthropic()`
// yields a client whose `messages.create` we control per-test.
const messagesCreate = vi.fn();
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create: messagesCreate };
  },
}));

// prisma is imported directly by the service (not via ctx); mock the models the
// tool executors + chat() touch. hoisted so the factory can reference it.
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
const updateAssistantLogFeedback = vi.fn();
vi.mock('@/server/repositories/portal-assistant.repository', () => ({
  createAssistantLog: (...a: unknown[]) => createAssistantLog(...a),
  updateAssistantLogFeedback: (...a: unknown[]) => updateAssistantLogFeedback(...a),
}));

import { chat, submitFeedback } from './portal-assistant.service';
import { HttpError, NotFoundError } from '../http/errors';

const usage = { input_tokens: 10, output_tokens: 5 };

/** A terminal text response (no tool use). */
function textResponse(text = 'hello') {
  return { stop_reason: 'end_turn', usage, content: [{ type: 'text', text }] };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ANTHROPIC_API_KEY = 'test-key';
  prismaMock.beneficiary.findUnique.mockResolvedValue({ preferredLanguage: 'es' });
  createAssistantLog.mockResolvedValue({ id: 'log-1' });
});

afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

describe('portal-assistant.chat', () => {
  it('throws 503 ai_unavailable when ANTHROPIC_API_KEY is missing', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    await expect(chat('b1', 'hi', [])).rejects.toMatchObject({
      constructor: HttpError,
      status: 503,
      code: 'ai_unavailable',
    });
  });

  it('returns the text reply and persists a log on a direct (no-tool) answer', async () => {
    messagesCreate.mockResolvedValueOnce(textResponse('Hola'));
    const res = await chat('b1', 'que tal', []);
    expect(res).toEqual({ reply: 'Hola', logId: 'log-1' });
    expect(createAssistantLog).toHaveBeenCalledWith(prismaMock, {
      beneficiaryId: 'b1',
      prompt: 'que tal',
      response: 'Hola',
    });
  });

  it('defaults preferredLanguage to "en" when the beneficiary has none', async () => {
    prismaMock.beneficiary.findUnique.mockResolvedValueOnce(null);
    messagesCreate.mockResolvedValueOnce(textResponse('Hi'));
    await chat('b1', 'hi', []);
    expect(messagesCreate).toHaveBeenCalledWith(
      expect.objectContaining({ system: expect.stringContaining('Respond in en.') }),
    );
  });

  it('caps history to the last 20 messages and appends the new user message', async () => {
    const history = Array.from({ length: 30 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `m${i}`,
    }));
    messagesCreate.mockResolvedValueOnce(textResponse());
    await chat('b1', 'newest', history);
    const sent = messagesCreate.mock.calls[0]![0].messages;
    // 20 sliced history + 1 new user message.
    expect(sent).toHaveLength(21);
    expect(sent[20]).toEqual({ role: 'user', content: 'newest' });
    expect(sent[0].content).toBe('m10'); // first kept after slice(-20)
  });

  it('runs the agentic loop: executes a scoped tool then returns the follow-up text', async () => {
    prismaMock.beneficiary_form_assignment.findMany.mockResolvedValue([
      { id: 'f1', status: 'pending', dueAt: new Date('2030-01-01'), formDefinition: { name: 'Intake' } },
    ]);
    messagesCreate
      .mockResolvedValueOnce({
        stop_reason: 'tool_use',
        usage,
        content: [{ type: 'tool_use', id: 'tu1', name: 'get_pending_forms', input: {} }],
      })
      .mockResolvedValueOnce(textResponse('You have 1 pending form.'));

    const res = await chat('b1', 'pending?', []);
    expect(res.reply).toBe('You have 1 pending form.');
    // Cross-tenant guard: the tool query is scoped to the JWT beneficiaryId.
    expect(prismaMock.beneficiary_form_assignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { beneficiaryId: 'b1', status: 'pending' } }),
    );
    // The second turn carries the tool_result back as a user message.
    const secondTurnMessages = messagesCreate.mock.calls[1]![0].messages;
    const toolResultMsg = secondTurnMessages.at(-1);
    expect(toolResultMsg.role).toBe('user');
    expect(toolResultMsg.content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'tu1' });
  });

  it('falls back to a default message when the final response has no text block', async () => {
    messagesCreate.mockResolvedValueOnce({ stop_reason: 'end_turn', usage, content: [] });
    const res = await chat('b1', 'hi', []);
    expect(res.reply).toBe('I was unable to generate a response. Please try again.');
  });

  it('an unknown tool name returns the error payload to the model (no throw)', async () => {
    messagesCreate
      .mockResolvedValueOnce({
        stop_reason: 'tool_use',
        usage,
        content: [{ type: 'tool_use', id: 'tu1', name: 'does_not_exist', input: {} }],
      })
      .mockResolvedValueOnce(textResponse('ok'));
    const res = await chat('b1', 'x', []);
    expect(res.reply).toBe('ok');
    const toolResult = messagesCreate.mock.calls[1]![0].messages.at(-1).content[0];
    expect(toolResult.content).toBe(JSON.stringify({ error: 'Unknown tool' }));
  });
});

describe('portal-assistant.submitFeedback', () => {
  it('resolves when the log update matches the beneficiary', async () => {
    updateAssistantLogFeedback.mockResolvedValue(true);
    await expect(submitFeedback('log-1', 'b1', 'up')).resolves.toBeUndefined();
    expect(updateAssistantLogFeedback).toHaveBeenCalledWith(prismaMock, 'log-1', 'b1', 'up');
  });

  it('throws NotFoundError when no log matches (wrong beneficiary / id)', async () => {
    updateAssistantLogFeedback.mockResolvedValue(false);
    await expect(submitFeedback('log-x', 'b1', 'down')).rejects.toBeInstanceOf(NotFoundError);
  });
});
