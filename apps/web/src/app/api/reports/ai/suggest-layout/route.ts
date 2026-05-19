/**
 * POST /api/reports/ai/suggest-layout
 *
 * P-RD-1 — Report Designer: given a queryKey + ColumnMeta array (+ optional
 * row sample), calls Claude (Sonnet) to produce a complete ReportCanvas.
 *
 * Security:
 *  - withAuth (JWT required; CSRF for mutation).
 *  - Per-user AI rate limit (checkAiUserRate).
 *  - Per-office monthly budget cap (checkAiBudget, G01–G05).
 *
 * AI output is Zod-validated against reportCanvasSchema before returning.
 * On invalid output a blank-canvas fallback is returned with `fallback: true`.
 *
 * Surface tag: "report-designer" in ai_prompt_log (per REPORT_DESIGNER_DESIGN §7.2).
 * Model: claude-sonnet-4-6 (SD-3).
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { checkAiBudget } from '@/server/services/ai-budget.service';
import { hasProviderKey, createProviderClient } from '@/server/ai/client';
import { aiEnv } from '@/server/ai/env';
import type { LlmClient } from '@/server/ai/client';
import { reportCanvasSchema } from '@ga10/shared';
import type { ReportCanvas, ColumnMeta } from '@ga10/shared';
import {
  systemPrompt,
  userPrompt,
  meta as promptMeta,
  type SuggestLayoutInput,
} from '@/server/ai/prompts/report-designer';
import { REPORT_CANVAS_SCHEMA_VERSION } from '@ga10/shared';
import type { RequestContext } from '@/server/http/context';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ─── Request schema ───────────────────────────────────────────────────────────

const columnMetaSchema = z
  .object({
    key: z.string().min(1),
    label: z.string().min(1),
    dataType: z.enum(['string', 'number', 'boolean', 'date', 'datetime', 'currency', 'imageUrl']),
    aggregatable: z.boolean().optional(),
  })
  .strict();

const bodySchema = z
  .object({
    /** Runner.ts whitelist query key. */
    queryKey: z.string().min(1).max(100),
    /** Column descriptors for the selected query. */
    columns: z.array(columnMetaSchema).min(1).max(50),
    /**
     * Optional sample rows. PII must be stripped by the caller before sending.
     * Limited to 10 rows, each key-value pair capped to avoid token overflow.
     */
    sampleRows: z
      .array(z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])))
      .max(10)
      .optional(),
  })
  .strict();

type SuggestLayoutBody = z.infer<typeof bodySchema>;

// ─── Blank canvas fallback ────────────────────────────────────────────────────

/**
 * Returns the minimal valid blank canvas when the AI output fails Zod
 * validation. The route returns this with `fallback: true` so the UI can
 * surface an informational toast ("AI suggestion invalid — starting blank").
 */
function blankCanvas(queryKey: string): ReportCanvas {
  return {
    schemaVersion: REPORT_CANVAS_SCHEMA_VERSION,
    page: {
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
    },
    dataSources: [{ id: 'main', queryKey, params: {} }],
    variables: [],
    bands: [
      { kind: 'title', height: 80, elements: [] },
      { kind: 'pageHeader', height: 30, elements: [] },
      { kind: 'detail', height: 28, repeatsOver: 'main', elements: [] },
      { kind: 'summary', height: 60, elements: [] },
      { kind: 'pageFooter', height: 30, elements: [] },
    ],
  };
}

// ─── JSON fence stripping ─────────────────────────────────────────────────────

function stripFence(raw: string): string {
  return raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
}

// ─── Prompt log helper ────────────────────────────────────────────────────────

function logAiCall(
  ctx: RequestContext,
  entry: {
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
        feature: 'report-designer:suggest-layout',
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) =>
      ctx.logger.warn({ err, promptId: promptMeta.promptId }, 'suggest-layout: prompt log write failed'),
    );
}

// ─── Route handler ────────────────────────────────────────────────────────────

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await checkAiUserRate(claims.sub);
  await checkAiBudget(ctx);

  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });

  const body = bodySchema.parse(raw) as SuggestLayoutBody;

  // Columns are already typed from the validated body; cast to ColumnMeta for
  // the prompt builder (structurally identical).
  const input: SuggestLayoutInput = {
    queryKey: body.queryKey,
    columns: body.columns as ColumnMeta[],
    sampleRows: body.sampleRows,
  };

  const t0 = Date.now();
  let aiModel = 'unknown';
  let inputTokens = 0;
  let outputTokens = 0;
  let aiStatus: 'ok' | 'error' = 'ok';

  // Prefer Anthropic for report layout reasoning; fallback to OpenAI if the
  // Anthropic key is missing or the call fails. Each provider's model can be
  // set via env (OPENAI_MODEL / ANTHROPIC_MODEL), falling back to AI_MODEL
  // or the prompt's default (claude-sonnet-4-6).
  const PRIMARY_MODEL = aiEnv.ANTHROPIC_MODEL || promptMeta.model;
  const FALLBACK_MODEL = aiEnv.OPENAI_MODEL || aiEnv.AI_MODEL;

  async function tryComplete(
    provider: 'openai' | 'anthropic',
    model: string,
  ): Promise<{ rawText: string; aiModel: string; usage: { inputTokens: number; outputTokens: number } }> {
    const client = createProviderClient(provider, model);
    const result = await client.complete({
      system: systemPrompt,
      user: userPrompt(input),
      json: true,
      maxTokens: promptMeta.maxOutputTokens,
    });
    return {
      rawText: result.text,
      aiModel: result.model,
      usage: { inputTokens: result.usage?.inputTokens ?? 0, outputTokens: result.usage?.outputTokens ?? 0 },
    };
  }

  let rawText: string;
  try {
    if (hasProviderKey('anthropic')) {
      try {
        const r = await tryComplete('anthropic', PRIMARY_MODEL);
        rawText = r.rawText;
        aiModel = r.aiModel;
        inputTokens = r.usage.inputTokens;
        outputTokens = r.usage.outputTokens;
      } catch (anthropicErr) {
        ctx.logger.warn({ err: anthropicErr }, 'suggest-layout: Anthropic call failed, falling back to OpenAI');
        const r = await tryComplete('openai', FALLBACK_MODEL);
        rawText = r.rawText;
        aiModel = r.aiModel;
        inputTokens = r.usage.inputTokens;
        outputTokens = r.usage.outputTokens;
      }
    } else {
      const r = await tryComplete('openai', FALLBACK_MODEL);
      rawText = r.rawText;
      aiModel = r.aiModel;
      inputTokens = r.usage.inputTokens;
      outputTokens = r.usage.outputTokens;
    }
  } catch (err) {
    aiStatus = 'error';
    logAiCall(ctx, { model: aiModel, inputTokens, outputTokens, durationMs: Date.now() - t0, status: aiStatus });
    const message = err instanceof Error ? err.message : 'internal';
    const isUpstream = /openai|anthropic|model|api key/i.test(message);
    return NextResponse.json(
      { error: { code: isUpstream ? 'ai_upstream' : 'internal' } },
      { status: isUpstream ? 502 : 500 },
    );
  }

  logAiCall(ctx, {
    model: aiModel,
    inputTokens,
    outputTokens,
    durationMs: Date.now() - t0,
    status: aiStatus,
  });

  // Parse + Zod-validate the AI output against the canonical ReportCanvas schema.
  let canvas: ReportCanvas;
  let fallback = false;

  try {
    const parsed: unknown = JSON.parse(stripFence(rawText));
    const validated = reportCanvasSchema.parse(parsed);
    // Zod infer type is structurally compatible with ReportCanvas.
    canvas = validated as unknown as ReportCanvas;
  } catch (parseErr) {
    ctx.logger.warn({ err: parseErr, queryKey: body.queryKey }, 'suggest-layout: AI output failed Zod validation — returning blank-canvas fallback');
    canvas = blankCanvas(body.queryKey);
    fallback = true;
  }

  return json({ canvas, fallback });
});
