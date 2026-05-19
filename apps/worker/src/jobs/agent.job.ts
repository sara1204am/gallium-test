import { Worker } from 'bullmq';
import OpenAI from 'openai';
import { redis, bullmqConnection } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';
import { AGENT_TOOLS, agentToolById, toOpenAiFunctionDef } from '@ga10/shared/types/agent-tools';
import { systemPrompt } from '@ga10/shared/types/agent-prompts';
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
  if (!env.OPENAI_API_KEY) return;
  try {
    const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });
    const embedRes = await openai.embeddings.create({
      model: 'text-embedding-3-small',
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

// ─── Agent Worker ─────────────────────────────────────────────────────────────

export interface AgentJobData {
  prompt: string;
  userId: string;
  context?: {
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    conversationId?: string;
  };
}

const MAX_TURNS = 5;

export const agentWorker = new Worker<AgentJobData>(
  'agent',
  async (job) => {
    const { prompt, userId, context } = job.data;
    const history = context?.history ?? [];

    if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY required for agent jobs');

    const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });
    const tools = AGENT_TOOLS.map(toOpenAiFunctionDef);

    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      ...history.map((m): OpenAI.Chat.ChatCompletionMessageParam => ({
        role: m.role,
        content: m.content,
      })),
      { role: 'user', content: prompt },
    ];

    const executedToolCalls: { name: string; args: Record<string, unknown>; result: string }[] = [];
    let finalContent = '';
    let inputTokensTotal = 0;
    let outputTokensTotal = 0;
    const t0 = Date.now();

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      await job.updateProgress(10 + turn * 15);

      const res = await openai.chat.completions.create({
        model: 'gpt-4o',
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
          model: 'gpt-4o',
          inputTokens: inputTokensTotal,
          outputTokens: outputTokensTotal,
          durationMs: Date.now() - t0,
          status: 'ok',
        },
      })
      .catch((err: unknown) => logger.warn({ err }, 'agent.job: prompt log failed'));

    void storeSemanticCache(prompt, finalContent);

    const donePayload: AgentDoneEvent = {
      jobId: job.id!,
      result: finalContent,
      toolCalls: executedToolCalls,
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
