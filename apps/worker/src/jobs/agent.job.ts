import { Worker } from 'bullmq';
import type OpenAI from 'openai';
import { redis, bullmqConnection } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';
import { buildAiClient, buildAiClientFor, hasAiKey } from '../ai/openai-client';
import { decryptSecret, isEncryptionConfigured } from '@ga10/shared/crypto/secret';
import { AGENT_TOOLS, agentToolById, toOpenAiFunctionDef } from '@ga10/shared/types/agent-tools';
import { buildSystemPrompt } from '@ga10/shared/types/agent-prompts';
import { type AgentCard, cardForToolCall } from '@ga10/shared/types/agent-cards';
import type { AgentDoneEvent, AgentFailedEvent, AgentHitlRequiredEvent } from '@ga10/shared/types/ws-events';

// ─── Semantic cache write (worker-side) ───────────────────────────────────────

interface SemanticCacheEntry {
  embedding: number[];
  response: string;
  ts: number;
}

const CACHE_KEY = 'ai:semantic:cache';
const MAX_CACHE_ENTRIES = 200;

async function storeSemanticCache(query: string, response: string): Promise<void> {
  if (!hasAiKey()) return;
  try {
    const openai = buildAiClient();
    const embedRes = await openai.embeddings.create({
      model: env.AI_EMBEDDING_MODEL,
      input: query.slice(0, 8000),
      dimensions: 1536,
    });
    const embedding = embedRes.data[0]?.embedding ?? [];
    if (embedding.length === 0) return;

    const count = await redis.hlen(CACHE_KEY);
    if (count >= MAX_CACHE_ENTRIES) {
      const all = await redis.hgetall(CACHE_KEY);
      const sorted = Object.entries(all)
        .map(([k, v]) => {
          try { return [k, JSON.parse(v) as SemanticCacheEntry] as const; }
          catch { return [k, { ts: 0, embedding: [], response: '' }] as const; }
        })
        .sort(([, a], [, b]) => a.ts - b.ts);
      const toRemove = sorted.slice(0, Math.floor(MAX_CACHE_ENTRIES / 4)).map(([k]) => k);
      if (toRemove.length > 0) await redis.hdel(CACHE_KEY, ...toRemove);
    }

    const id = crypto.randomUUID();
    await redis.hset(CACHE_KEY, id, JSON.stringify({ embedding, response, ts: Date.now() }));
  } catch (err) {
    logger.warn({ err }, 'agent.job: semantic cache store failed');
  }
}

// ─── Per-user LLM client (BYO key) ─────────────────────────────────────────────
// Use the signed-in user's encrypted BYO key + base URL + model when configured;
// otherwise fall back to the shared AI_KEY. The plaintext key never leaves the
// worker process (decrypted here, not stored in job.data).
async function resolveAiClient(userId: string): Promise<{ client: OpenAI; model: string }> {
  try {
    const s = await prisma.user_ai_settings.findUnique({ where: { userId } });
    if (s?.apiKeyEnc && isEncryptionConfigured()) {
      const apiKey = decryptSecret(s.apiKeyEnc);
      if (apiKey) {
        return { client: buildAiClientFor(apiKey, s.baseUrl ?? undefined), model: s.model || env.AI_MODEL };
      }
    }
  } catch (err) {
    logger.warn({ err }, 'agent.job: BYO key resolution failed; falling back to shared key');
  }
  if (!hasAiKey()) {
    throw new Error('No AI key available (no per-user BYO key and AI_KEY is unset)');
  }
  return { client: buildAiClient(), model: env.AI_MODEL };
}

// ─── Tool execution ───────────────────────────────────────────────────────────

interface ExecuteResult { result?: string; needsConfirmation?: boolean; }

function executeAgentTool(
  toolId: string,
  args: Record<string, unknown>,
  confirmed: boolean,
): ExecuteResult {
  const tool = agentToolById(toolId);
  if (!tool) return { result: `unknown tool: ${toolId}` };
  if (tool.irreversible && !confirmed) return { needsConfirmation: true };
  return { result: JSON.stringify({ tool: toolId, args, status: 'executed' }) };
}

// search_records → REAL beneficiary lookup in the DB → record cards carrying the
// actual /beneficiaries/<id> deep-link (so "open the record for X" navigates to
// a real record). Falls back to the filtered-list card on no match / error.
async function searchRecordCards(args: Record<string, unknown>): Promise<AgentCard[]> {
  const query = String(args.query ?? '').trim();
  const entity = String(args.entity ?? 'beneficiary').toLowerCase();
  const listFallback = (): AgentCard[] => {
    const c = cardForToolCall('search_records', args);
    return c ? [c] : [];
  };
  if (!query || entity.startsWith('alert')) return listFallback();
  try {
    const terms = query.split(/\s+/).filter(Boolean);
    const rows = await prisma.beneficiary.findMany({
      where: {
        softDelete: false,
        AND: terms.map((term) => ({
          OR: [
            { firstName: { contains: term, mode: 'insensitive' as const } },
            { lastName: { contains: term, mode: 'insensitive' as const } },
            { email: { contains: term, mode: 'insensitive' as const } },
          ],
        })),
      },
      select: { id: true, firstName: true, lastName: true, email: true },
      take: 5,
    });
    if (rows.length === 0) return listFallback();
    return rows.map(
      (r): AgentCard => ({
        type: 'record',
        title: [r.firstName, r.lastName].filter(Boolean).join(' ') || r.email || r.id,
        sub: r.email ?? undefined,
        dest: `/beneficiaries/${r.id}`,
        icon: 'pi-user',
        cta: 'Open',
      }),
    );
  } catch (err) {
    logger.warn({ err }, 'agent.job: beneficiary search failed; using list fallback');
    return listFallback();
  }
}

// ─── Agent Worker ─────────────────────────────────────────────────────────────

export interface AgentJobData {
  prompt: string;
  userId: string;
  roles?: string[];
  context?: {
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    conversationId?: string;
  };
}

const MAX_TURNS = 5;

export const agentWorker = new Worker<AgentJobData>(
  'agent',
  async (job) => {
    const { prompt, userId, roles, context } = job.data;
    const history = context?.history ?? [];

    const { client: openai, model } = await resolveAiClient(userId);
    const tools = AGENT_TOOLS.map(toOpenAiFunctionDef);

    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: buildSystemPrompt(roles ?? []) },
      ...history.map((m): OpenAI.Chat.ChatCompletionMessageParam => ({
        role: m.role,
        content: m.content,
      })),
      { role: 'user', content: prompt },
    ];

    const executedToolCalls: { name: string; args: Record<string, unknown>; result: string }[] = [];
    const cards: AgentCard[] = [];
    let finalContent = '';
    let inputTokensTotal = 0;
    let outputTokensTotal = 0;
    const t0 = Date.now();

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      await job.updateProgress(10 + turn * 15);

      const res = await openai.chat.completions.create({
        model,
        messages,
        tools,
        tool_choice: 'auto',
        max_completion_tokens: 2000,
      });

      inputTokensTotal += res.usage?.prompt_tokens ?? 0;
      outputTokensTotal += res.usage?.completion_tokens ?? 0;

      const choice = res.choices[0];
      if (!choice) break;

      if (choice.finish_reason === 'stop' || !choice.message.tool_calls?.length) {
        finalContent = choice.message.content ?? '';
        break;
      }

      messages.push({
        role: 'assistant',
        content: choice.message.content ?? null,
        tool_calls: choice.message.tool_calls,
      });

      let hitlRequired = false;
      for (const tc of choice.message.tool_calls) {
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(tc.function.arguments) as Record<string, unknown>; }
        catch { args = {}; }

        // search_records does a real DB lookup → record cards with real IDs.
        if (tc.function.name === 'search_records') {
          const found = await searchRecordCards(args);
          cards.push(...found);
          const resultText = found.length
            ? `Found ${found.length} matching record(s): ${found.map((c) => ('title' in c ? c.title : '')).join('; ')}`
            : 'No matching records found.';
          executedToolCalls.push({ name: tc.function.name, args, result: resultText });
          messages.push({ role: 'tool', content: resultText, tool_call_id: tc.id });
          continue;
        }

        const execResult = executeAgentTool(tc.function.name, args, false);

        if (execResult.needsConfirmation) {
          await redis.set(
            `agent:hitl:${job.id}`,
            JSON.stringify({ toolId: tc.function.name, args, messages, turn }),
            'EX',
            300,
          );
          const hitlPayload: AgentHitlRequiredEvent = {
            jobId: job.id!,
            toolId: tc.function.name,
            toolName: tc.function.name,
            args,
          };
          hub.emit(`user:${userId}`, 'agent:hitl_required', hitlPayload);
          hitlRequired = true;
          break;
        }

        executedToolCalls.push({ name: tc.function.name, args, result: execResult.result ?? '' });
        const card = cardForToolCall(tc.function.name, args);
        if (card) cards.push(card);
        messages.push({ role: 'tool', content: execResult.result ?? '', tool_call_id: tc.id });
      }

      if (hitlRequired) {
        await job.updateProgress(50);
        return;
      }
    }

    await job.updateProgress(90);

    await prisma.ai_prompt_log
      .create({
        data: {
          userId,
          feature: 'ai-agent',
          model,
          inputTokens: inputTokensTotal,
          outputTokens: outputTokensTotal,
          durationMs: Date.now() - t0,
          status: 'ok',
        },
      })
      .catch((err: unknown) => logger.warn({ err }, 'agent.job: prompt log failed'));

    // Only cache plain-text answers; card-bearing replies are request-specific.
    if (cards.length === 0) void storeSemanticCache(prompt, finalContent);

    const donePayload: AgentDoneEvent = {
      jobId: job.id!,
      result: finalContent,
      toolCalls: executedToolCalls,
      cards,
    };
    hub.emit(`user:${userId}`, 'agent:done', donePayload);

    logger.info(
      { jobId: job.id, userId, turns: executedToolCalls.length, inputTokens: inputTokensTotal, outputTokens: outputTokensTotal },
      'agent.job: complete',
    );
  },
  { connection: bullmqConnection.connection, concurrency: 3 },
);

agentWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'agent.job: failed');
  if (job?.data.userId) {
    const payload: AgentFailedEvent = {
      jobId: job.id!,
      error: err instanceof Error ? err.message : String(err),
    };
    hub.emit(`user:${job.data.userId}`, 'agent:failed', payload);
  }
});
