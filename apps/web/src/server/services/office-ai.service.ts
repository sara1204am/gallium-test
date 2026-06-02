// Office AI service — Fill GPS (geocoding, LLM fallback) + Standardize Address (LLM).
//
// Reuses the same AI infra as ai.service.ts. The prompt-log helper and the
// JSON-extraction helper there are module-private, so we replicate the small
// equivalents here (same behaviour) rather than widen the public surface of
// ai.service.ts.
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import { getLangfuse } from '../ai/langfuse';
import { geocode } from './geocoding.service';
import {
  systemPrompt,
  userPrompt,
  addressStandardizeOutputSchema,
  type AddressStandardizeOutput,
  gpsSystemPrompt,
  gpsUserPrompt,
  gpsOutputSchema,
} from '../ai/prompts/office-address';
import type { OfficeGpsInput, OfficeStandardizeInput } from '../http/schemas/ai';

const COORD_RE = /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/;

// ─── Prompt log helper (mirrors ai.service.ts logPrompt) ──────────────────────
// Fire-and-forget: never blocks the response; failure is swallowed + logged.
function logPrompt(
  ctx: RequestContext,
  entry: {
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    durationMs: number;
    status: 'ok' | 'error';
    input?: string;
    output?: string;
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
      metadata: { officeId: ctx.user?.officeIds?.[0], status: entry.status },
    });
    trace.generation({
      name: entry.feature,
      model: entry.model,
      input: entry.input,
      output: entry.output,
      usage: { promptTokens: entry.inputTokens, completionTokens: entry.outputTokens },
      endTime: new Date(),
      statusMessage: entry.status,
    });
    void lf.flushAsync().catch((err: unknown) => ctx.logger.warn({ err }, 'langfuse: flush failed'));
  }
}

// Strip fences / prose and extract the first {...} block. Mirrors
// ai.service.ts tryExtractJson.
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

// ─── Fill GPS ─────────────────────────────────────────────────────────────────

export async function officeFillGps(
  ctx: RequestContext,
  roles: string[],
  input: OfficeGpsInput,
): Promise<{ gpsCoordinates: string }> {
  // Gate with the same AI capability used by every other AI service.
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  const parts = [input.address, input.cityCt, input.regionCt, input.countryCt]
    .map((p) => (p ?? '').trim())
    .filter(Boolean);
  if (parts.length === 0) {
    throw new BadRequestError('missing_info');
  }
  const query = parts.join(', ');

  // 1. Geocoding provider (Nominatim / stub). Best-effort, never throws.
  const geo = await geocode(ctx, query);
  let coords: string | null = null;
  if (geo) {
    coords = `${geo.latitude},${geo.longitude}`;
  } else {
    // 2. LLM fallback for approximate coordinates.
    const t0 = Date.now();
    const result = await llm().complete({
      system: gpsSystemPrompt,
      user: gpsUserPrompt(query),
      json: true,
      maxTokens: 128,
    });
    logPrompt(ctx, {
      feature: 'office-fill-gps',
      model: result.model,
      inputTokens: result.usage?.inputTokens ?? 0,
      outputTokens: result.usage?.outputTokens ?? 0,
      durationMs: Date.now() - t0,
      status: 'ok',
      input: query,
      output: result.text,
    });

    const parsed = tryExtractJson(result.text);
    const v = gpsOutputSchema.safeParse(parsed);
    if (v.success) {
      coords = `${v.data.lat},${v.data.lng}`;
    }
  }

  if (!coords) {
    throw new BadRequestError('gps_unresolved');
  }
  if (!COORD_RE.test(coords)) {
    ctx.logger.warn({ coords }, 'office.fillGps: produced malformed coordinate string');
    throw new BadRequestError('gps_unresolved');
  }

  ctx.logger.info({ provider: geo?.provider ?? 'llm' }, 'office.fillGps');
  return { gpsCoordinates: coords };
}

// ─── Standardize address ──────────────────────────────────────────────────────

export async function officeStandardizeAddress(
  ctx: RequestContext,
  roles: string[],
  input: OfficeStandardizeInput,
): Promise<AddressStandardizeOutput> {
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  const t0 = Date.now();
  const user = userPrompt(input.address);
  const result = await llm().complete({
    system: systemPrompt,
    user,
    json: true,
    maxTokens: 256,
  });
  logPrompt(ctx, {
    feature: 'office-standardize-address',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
    input: user,
    output: result.text,
  });

  const parsed = tryExtractJson(result.text);
  if (!parsed) {
    ctx.logger.warn(
      { preview: result.text.slice(0, 400), model: result.model },
      'office.standardizeAddress: model returned non-JSON',
    );
    throw new BadRequestError('ai_invalid_response');
  }

  const v = addressStandardizeOutputSchema.safeParse(parsed);
  if (!v.success) {
    ctx.logger.warn(
      { details: v.error.flatten(), preview: result.text.slice(0, 400), model: result.model },
      'office.standardizeAddress: response failed schema',
    );
    throw new BadRequestError('ai_invalid_response');
  }

  ctx.logger.info({ model: result.model }, 'office.standardizeAddress');
  return v.data;
}
