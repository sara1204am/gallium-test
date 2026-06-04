import type { CanvasState, ParameterDef, RecognizedSpec } from '@ga10/shared';
import { recognizedSpecSchema } from '@ga10/shared';
import type { RequestContext } from '@/server/http/context';
import { UnauthorizedError, ForbiddenError, BadRequestError } from '@/server/http/errors';
import { enforceForUser } from '@/server/auth/acl';
import { recognizeTemplate } from '@/server/reports/ai/template-recognizer';
import { buildCanvasFromRecognition } from '@/server/reports/import/recognition-to-canvas';
import { coerceRecognizedSpec } from '@/server/reports/import/coerce-spec';
import { rasterizePdfFirstPage } from '@/server/reports/import/rasterize-pdf';
import { llm } from '@/server/ai/client';
import { SPEC_REFINE_SYSTEM, buildRefineUser } from '@/server/ai/prompts/report-spec-refine';

/** Normalize block ids to be deterministic + globally unique: `p<page>b<block>`.
 *  The model can emit duplicate ids; the review panel uses block.id as the edit/identity key. */
function normalizeBlockIds(spec: RecognizedSpec): RecognizedSpec {
  return {
    ...spec,
    pages: spec.pages.map((p, pi) => ({
      ...p,
      blocks: p.blocks.map((b, bi) => ({ ...b, id: `p${pi + 1}b${bi + 1}` })),
    })),
  };
}

/** Recognize an uploaded image into a RecognizedSpec (vision path). Block ids are
 *  normalized to be deterministic + globally unique: the model can emit duplicate
 *  ids, and the review panel uses block.id as the edit/identity key.
 *  Returns the wrapped shape `{ spec, previewImage, previewMimeType }` so the
 *  review panel can display the original document behind bbox overlays (F3).
 *  `previewMimeType` is the REAL mime of the uploaded bytes so non-PNG images
 *  render correctly in the `<img>` data URL. */
export async function recognizeImageToSpec(
  ctx: RequestContext,
  imageBase64: string,
  mimeType: string,
): Promise<{ spec: RecognizedSpec; previewImage: string; previewMimeType: string }> {
  const spec = await recognizeTemplate(ctx, imageBase64, mimeType);
  return { spec: normalizeBlockIds(spec), previewImage: imageBase64, previewMimeType: mimeType };
}

/** Rasterize a PDF's first page to PNG and run the §19 vision path on it.
 *  Brief §19.1: "PDF → primera página como PNG → runVision". Reuses the image
 *  pipeline (recognizeImageToSpec) verbatim — same provider-policy logging and
 *  block-id normalization. The previewImage in the returned shape is the base64
 *  PNG of the first page; previewMimeType is always 'image/png'. */
export async function recognizePdfToSpec(
  ctx: RequestContext,
  buffer: Buffer,
): Promise<{ spec: RecognizedSpec; previewImage: string; previewMimeType: string }> {
  const { firstPagePng } = await rasterizePdfFirstPage(buffer);
  return recognizeImageToSpec(ctx, firstPagePng.toString('base64'), 'image/png');
}

/** Deterministically build an editable canvas from a (possibly user-edited) spec. */
export function generateCanvasFromSpec(spec: RecognizedSpec): CanvasState {
  return buildCanvasFromRecognition(spec);
}

function detectedToParameters(spec: RecognizedSpec): ParameterDef[] {
  return spec.detectedVariables.map((name) => ({ name, type: 'string' as const }));
}

const REFINE_FEATURE = 'reports:refine-spec';

function logRefine(
  ctx: RequestContext,
  entry: { model: string; inputTokens: number; outputTokens: number; durationMs: number; status: 'ok' | 'error' },
): void {
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: REFINE_FEATURE,
        surface: 'web',
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'reports: refine-spec prompt log write failed'));
}

/** Refine an (already user-edited) RecognizedSpec via the text LLM. §19-compliant:
 *  provider-policy `llm()`, ai_prompt_log spend, and Zod validation of the output. */
export async function refineSpec(ctx: RequestContext, spec: RecognizedSpec, instruction: string): Promise<RecognizedSpec> {
  const startedAt = Date.now();
  const res = await llm().complete({
    system: SPEC_REFINE_SYSTEM,
    user: buildRefineUser(spec, instruction),
    json: true,
    maxTokens: 4096,
  });

  logRefine(ctx, {
    model: res.model,
    inputTokens: res.usage?.inputTokens ?? 0,
    outputTokens: res.usage?.outputTokens ?? 0,
    durationMs: Date.now() - startedAt,
    status: 'ok',
  });

  const cleaned = res.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new BadRequestError('refine_invalid_json');
  }
  // The refine LLM drifts from the strict schema (numeric fontWeight, extra
  // style keys, out-of-range bbox). Coerce before validating so valid-shaped
  // refinements aren't rejected over cosmetic noise.
  const result = recognizedSpecSchema.safeParse(coerceRecognizedSpec(parsed));
  if (!result.success) {
    throw new BadRequestError('refine_invalid_shape', result.error.flatten());
  }
  return normalizeBlockIds(result.data);
}

/** Persist a new draft ReportTemplate from a generated canvas + spec metadata. */
export async function createTemplateFromSpec(
  ctx: RequestContext,
  canvas: CanvasState,
  spec: RecognizedSpec,
  name: string,
): Promise<{ templateId: string }> {
  const user = ctx.user;
  if (!user?.id) throw new UnauthorizedError('unauthenticated');
  const allowed = await enforceForUser(ctx.prisma, user.id, user.roles, 'report:template', 'write');
  if (!allowed) throw new ForbiddenError('report:template:write');
  const id = crypto.randomUUID();
  const created = await ctx.prisma.reportTemplate.create({
    data: {
      id,
      name,
      slug: `template-${id}`,
      category: 'general',
      tags: [],
      version: '1.0',
      engine: 'auto',
      canvasJson: canvas as unknown as Parameters<typeof ctx.prisma.reportTemplate.create>[0]['data']['canvasJson'],
      datasources: [],
      parameters: detectedToParameters(spec) as unknown as Parameters<typeof ctx.prisma.reportTemplate.create>[0]['data']['parameters'],
      ownerId: user.id,
      updatedAt: Date.now() / 1000,
    },
  });
  return { templateId: created.id };
}
