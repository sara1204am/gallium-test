import OpenAI from 'openai';
import type { RequestContext } from '../http/context';
import { ForbiddenError, BadRequestError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import { getLangfuse } from '../ai/langfuse';
import { aiEnv } from '../ai/env';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
  type VoiceFillInput,
  type VoiceFillOutput,
} from '../ai/prompts/voice-fill';

function logPrompt(
  ctx: RequestContext,
  entry: {
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    durationMs: number;
    status: 'ok' | 'error';
  },
): void {
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: entry.feature,
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'ai: prompt log write failed'));

  const lf = getLangfuse();
  if (lf) {
    const trace = lf.trace({
      name: entry.feature,
      userId: ctx.user?.id,
      metadata: { officeId: ctx.user?.officeIds?.[0] },
    });
    trace.generation({
      name: entry.feature,
      model: entry.model,
      usage: { promptTokens: entry.inputTokens, completionTokens: entry.outputTokens },
      endTime: new Date(),
      statusMessage: entry.status,
    });
    void lf.flushAsync().catch((err: unknown) => ctx.logger.warn({ err }, 'langfuse: flush failed'));
  }
}

function tryExtractJson(text: string): unknown | null {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fence?.[1] ?? trimmed).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

export interface VoiceFillParams {
  audioBuffer: Buffer;
  fileName: string;
  fields: Array<{ key: string; label: string; type: string }>;
  language?: string;
}

export interface VoiceFillResult {
  transcript: string;
  extracted: VoiceFillOutput['extracted'];
}

export async function processVoiceFill(
  ctx: RequestContext,
  roles: string[],
  params: VoiceFillParams,
): Promise<VoiceFillResult> {
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  if (!aiEnv.AI_KEY) {
    throw new BadRequestError('ai_upstream_unavailable');
  }

  // 1. Transcribe via Whisper (OpenAI-compatible /audio/transcriptions).
  const openai = new OpenAI({
    apiKey: aiEnv.AI_KEY,
    timeout: 30_000,
    ...(aiEnv.AI_BASE_URL ? { baseURL: aiEnv.AI_BASE_URL } : {}),
  });
  const ext = params.fileName.split('.').pop()?.toLowerCase() ?? 'webm';
  const audioFile = new File([new Uint8Array(params.audioBuffer)], params.fileName, { type: `audio/${ext}` });

  const t0 = Date.now();
  let transcript: string;
  try {
    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: 'whisper-1',
      language: params.language ?? 'en',
    });
    transcript = transcription.text;
  } catch (err) {
    ctx.logger.error({ err }, 'voice-fill: whisper transcription failed');
    throw new BadRequestError('ai_upstream');
  }

  ctx.logger.info({ len: transcript.length, ms: Date.now() - t0 }, 'voice-fill: transcript done');

  if (!transcript.trim()) {
    return { transcript, extracted: [] };
  }

  // 2. Extract fields via LLM
  const promptInput: VoiceFillInput = {
    transcript,
    fields: params.fields,
    language: params.language,
  };

  const userMsg = userPrompt(promptInput);
  const t1 = Date.now();
  const result = await llm().complete({
    system: systemPrompt,
    user: userMsg,
    json: true,
    maxTokens: 600,
  });
  logPrompt(ctx, {
    feature: 'voice-fill',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t1,
    status: 'ok',
  });

  const parsed = tryExtractJson(result.text);
  if (!parsed) {
    ctx.logger.warn({ transcript: transcript.slice(0, 200) }, 'voice-fill: non-JSON extraction response');
    return { transcript, extracted: [] };
  }

  const validated = outputSchema.safeParse(parsed);
  if (!validated.success) {
    ctx.logger.warn({ err: validated.error.flatten() }, 'voice-fill: extraction schema mismatch');
    return { transcript, extracted: [] };
  }

  ctx.logger.info(
    { model: result.model, fields: validated.data.extracted.length },
    'ai.voiceFill',
  );
  return { transcript, extracted: validated.data.extracted };
}
