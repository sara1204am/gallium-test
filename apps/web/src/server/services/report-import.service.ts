import type { CanvasState, ParameterDef, RecognizedSpec } from '@ga10/shared';
import type { RequestContext } from '@/server/http/context';
import { UnauthorizedError, ForbiddenError } from '@/server/http/errors';
import { enforceForUser } from '@/server/auth/acl';
import { recognizeTemplate } from '@/server/reports/ai/template-recognizer';
import { buildCanvasFromRecognition } from '@/server/reports/import/recognition-to-canvas';
import { rasterizePdfFirstPage } from '@/server/reports/import/rasterize-pdf';

/** Recognize an uploaded image into a RecognizedSpec (vision path). Block ids are
 *  normalized to be deterministic + globally unique: the model can emit duplicate
 *  ids, and the review panel uses block.id as the edit/identity key. */
export async function recognizeImageToSpec(
  ctx: RequestContext,
  imageBase64: string,
  mimeType: string,
): Promise<RecognizedSpec> {
  const spec = await recognizeTemplate(ctx, imageBase64, mimeType);
  return {
    ...spec,
    pages: spec.pages.map((p, pi) => ({
      ...p,
      blocks: p.blocks.map((b, bi) => ({ ...b, id: `p${pi + 1}b${bi + 1}` })),
    })),
  };
}

/** Rasterize a PDF's first page to PNG and run the §19 vision path on it.
 *  Brief §19.1: "PDF → primera página como PNG → runVision". Reuses the image
 *  pipeline (recognizeImageToSpec) verbatim — same provider-policy logging and
 *  block-id normalization. */
export async function recognizePdfToSpec(ctx: RequestContext, buffer: Buffer): Promise<RecognizedSpec> {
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
