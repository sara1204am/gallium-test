// Read-only AI assistant for portal beneficiaries.
//
// Tools fetch the beneficiary's own data only. beneficiaryId is pinned from
// the JWT claims; it is NEVER accepted from tool inputs or client payloads.
//
// System prompt (spec PD-2/PD-3):
//   - Read-only. No actions, no mutations.
//   - Replies in beneficiary's preferredLanguage.
//   - Only answers questions about the beneficiary's own data.
//
// PII policy: user message text and assistant reply text are stored in
// portal_assistant_log for audit/feedback. Only token counts are logged to
// the server logger (never full content).
import Anthropic from '@anthropic-ai/sdk';
import { prisma } from '@/server/prisma';
import { NotFoundError, HttpError } from '@/server/http/errors';
import {
  createAssistantLog,
  updateAssistantLogFeedback,
} from '@/server/repositories/portal-assistant.repository';

// ── Anthropic client (lazy-initialised per-invocation) ───────────────────────

function getAnthropicClient(): Anthropic {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    throw new HttpError(503, 'ai_unavailable', 'ANTHROPIC_API_KEY is not configured');
  }
  return new Anthropic({ apiKey: key });
}

const MODEL = 'claude-haiku-4-5-20251001';
const MAX_TOKENS = 1024;

// ── Tool definitions ──────────────────────────────────────────────────────────
//
// Prompt caching: cache_control on the LAST tool marks the entire tools array
// as a cacheable block. On a cache hit Anthropic charges ~10% of input cost for
// the cached content. Caching only fires when cumulative cached input exceeds
// the model minimum (2048 tokens for Haiku-class), so on short conversations
// this is a no-op; on multi-turn or tool-heavy conversations it accumulates.

const TOOLS: Anthropic.Tool[] = [
  {
    name: 'get_pending_forms',
    description: 'Get the list of pending form assignments for this beneficiary.',
    input_schema: { type: 'object' as const, properties: {}, required: [] },
  },
  {
    name: 'get_recent_documents',
    description: 'Get recent documents uploaded by or for this beneficiary (last 10).',
    input_schema: { type: 'object' as const, properties: {}, required: [] },
  },
  {
    name: 'get_upcoming_events',
    description: 'Get upcoming calendar events for this beneficiary (next 30 days).',
    input_schema: { type: 'object' as const, properties: {}, required: [] },
  },
  {
    name: 'get_notifications',
    description: 'Get recent notifications for this beneficiary (last 10).',
    input_schema: { type: 'object' as const, properties: {}, required: [] },
  },
  {
    name: 'get_open_tickets',
    description: 'Get open support tickets for this beneficiary.',
    // Last tool carries cache_control — caches the entire tools array.
    input_schema: { type: 'object' as const, properties: {}, required: [] },
    cache_control: { type: 'ephemeral' },
  },
];

// ── Tool execution ────────────────────────────────────────────────────────────
// Each function runs a Prisma query scoped to beneficiaryId.
// Cross-tenant guard: beneficiaryId is ALWAYS the JWT value, never from tool input.

async function executeTool(toolName: string, beneficiaryId: string): Promise<string> {
  switch (toolName) {
    case 'get_pending_forms': {
      const rows = await prisma.beneficiary_form_assignment.findMany({
        where: { beneficiaryId, status: 'pending' },
        select: {
          id: true,
          status: true,
          dueAt: true,
          formDefinition: { select: { name: true } },
        },
        orderBy: { dueAt: 'asc' },
        take: 20,
      });
      return JSON.stringify(
        rows.map((r) => ({
          id: r.id,
          name: r.formDefinition?.name ?? 'Form',
          dueAt: r.dueAt?.toISOString() ?? null,
        })),
      );
    }

    case 'get_recent_documents': {
      const rows = await prisma.dms.findMany({
        where: {
          model: 'beneficiary',
          modelId: beneficiaryId,
          softDelete: false,
        },
        select: { id: true, name: true, categoryCt: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      });
      return JSON.stringify(
        rows.map((r) => ({
          id: r.id,
          name: r.name,
          category: r.categoryCt ?? null,
          createdAt: r.createdAt?.toISOString() ?? null,
        })),
      );
    }

    case 'get_upcoming_events': {
      const now = new Date();
      const future = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const rows = await prisma.portal_calendar_event.findMany({
        where: {
          beneficiaryId,
          softDelete: false,
          startsAt: { gte: now, lte: future },
        },
        select: { id: true, title: true, startsAt: true, endsAt: true, location: true },
        orderBy: { startsAt: 'asc' },
        take: 20,
      });
      return JSON.stringify(
        rows.map((r) => ({
          id: r.id,
          title: r.title,
          startAt: r.startsAt.toISOString(),
          endAt: r.endsAt?.toISOString() ?? null,
          location: r.location ?? null,
        })),
      );
    }

    case 'get_notifications': {
      const rows = await prisma.portal_notification.findMany({
        where: { beneficiaryId },
        select: { id: true, type: true, title: true, body: true, readAt: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      });
      return JSON.stringify(
        rows.map((r) => ({
          id: r.id,
          type: r.type,
          title: r.title,
          read: r.readAt !== null,
          createdAt: r.createdAt.toISOString(),
        })),
      );
    }

    case 'get_open_tickets': {
      const rows = await prisma.portal_support_ticket.findMany({
        where: {
          beneficiaryId,
          status: { in: ['OPEN', 'IN_PROGRESS', 'AWAITING_BENEFICIARY'] },
        },
        select: {
          id: true,
          number: true,
          subject: true,
          status: true,
          priority: true,
          createdAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 20,
      });
      return JSON.stringify(
        rows.map((r) => ({
          id: r.id,
          number: r.number,
          subject: r.subject,
          status: r.status,
          priority: r.priority,
          createdAt: r.createdAt.toISOString(),
        })),
      );
    }

    default:
      return JSON.stringify({ error: 'Unknown tool' });
  }
}

// ── System prompt ─────────────────────────────────────────────────────────────
//
// Split into a language-invariant base + a language-specific tail so the base
// is shared across every beneficiary's cache. cache_control on the base block
// caches everything up to and including it; the language line trails uncached
// (small, varies per beneficiary, not worth its own cache entry).

const SYSTEM_BASE = [
  'You are a helpful assistant for beneficiaries of this organisation.',
  'You have read-only access to the user\'s own data through the provided tools.',
  'Answer only questions about their data. Do not take any actions or make any changes.',
  'Be concise and helpful. If you cannot find relevant data, say so politely.',
].join(' ');

function buildSystemBlocks(preferredLanguage: string): Anthropic.TextBlockParam[] {
  return [
    { type: 'text', text: SYSTEM_BASE, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: `Respond in ${preferredLanguage}.` },
  ];
}

// ── Cache stats helper ───────────────────────────────────────────────────────
//
// Log cache hit/miss ratios per call so we can audit the savings without
// guessing. Shape mirrors the prototypes' `usage` dict (TDH-cym + drug-policy)
// so log lines aggregate cleanly across the org.

interface CallUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

function logCacheStats(label: string, usage: CallUsage): void {
  const created = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const total = usage.input_tokens + created + read;
  const hitRatio = total > 0 ? (read / total) : 0;
  // Single structured line, low-cost log. Grep for "ai.cache" to aggregate.
  console.log(
    JSON.stringify({
      tag: 'ai.cache',
      label,
      input: usage.input_tokens,
      cache_created: created,
      cache_read: read,
      output: usage.output_tokens,
      hit_ratio: Number(hitRatio.toFixed(3)),
    }),
  );
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatResult {
  reply: string;
  logId: string;
}

/** Chat with the assistant. beneficiaryId MUST come from JWT claims. */
export async function chat(
  beneficiaryId: string,
  message: string,
  history: ChatMessage[],
): Promise<ChatResult> {
  const anthropic = getAnthropicClient();

  // Fetch preferred language for system prompt.
  const bene = await prisma.beneficiary.findUnique({
    where: { id: beneficiaryId },
    select: { preferredLanguage: true },
  });
  const preferredLanguage = bene?.preferredLanguage ?? 'en';

  // Build messages array from history + new user message.
  // Cap history at last 10 exchanges (20 messages) to bound token spend.
  const historySlice = history.slice(-20);
  const messages: Anthropic.MessageParam[] = [
    ...historySlice.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user' as const, content: message },
  ];

  // Agentic loop: handle tool_use blocks until a final text reply is reached.
  let promptTokens = 0;
  let completionTokens = 0;
  let cacheReadTokens = 0;
  let cacheCreationTokens = 0;
  let round = 0;
  let finalReply = '';

  const loop = async (currentMessages: Anthropic.MessageParam[]): Promise<string> => {
    round += 1;
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: buildSystemBlocks(preferredLanguage),
      tools: TOOLS,
      messages: currentMessages,
    });

    promptTokens += response.usage.input_tokens;
    completionTokens += response.usage.output_tokens;
    cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;
    cacheCreationTokens += response.usage.cache_creation_input_tokens ?? 0;
    logCacheStats(`portal-assistant.round-${round}`, response.usage);

    if (response.stop_reason === 'tool_use') {
      // Execute all tool_use blocks in this turn.
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type === 'tool_use') {
          const result = await executeTool(block.name, beneficiaryId);
          toolResults.push({
            type: 'tool_result' as const,
            tool_use_id: block.id,
            content: result,
          });
        }
      }

      // Continue the conversation with the tool results.
      const nextMessages: Anthropic.MessageParam[] = [
        ...currentMessages,
        { role: 'assistant' as const, content: response.content },
        { role: 'user' as const, content: toolResults },
      ];
      return loop(nextMessages);
    }

    // Extract text from the final response.
    for (const block of response.content) {
      if (block.type === 'text') {
        return block.text;
      }
    }
    return 'I was unable to generate a response. Please try again.';
  };

  finalReply = await loop(messages);

  // Aggregate cache stats across the full agentic chain.
  logCacheStats('portal-assistant.total', {
    input_tokens: promptTokens,
    output_tokens: completionTokens,
    cache_creation_input_tokens: cacheCreationTokens,
    cache_read_input_tokens: cacheReadTokens,
  });

  // Log to portal_assistant_log. Per PII policy: only token counts go to the
  // server logger; the prompt/response text is stored in the DB for audit.
  const log = await createAssistantLog(prisma, {
    beneficiaryId,
    prompt: message,
    response: finalReply,
  });

  return { reply: finalReply, logId: log.id };
}

/** Submit 👍/👎 feedback for a log entry. beneficiaryId must match the log. */
export async function submitFeedback(
  logId: string,
  beneficiaryId: string,
  feedback: 'up' | 'down',
): Promise<void> {
  const updated = await updateAssistantLogFeedback(prisma, logId, beneficiaryId, feedback);
  if (!updated) throw new NotFoundError('assistant_log_not_found');
}
