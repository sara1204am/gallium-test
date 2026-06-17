import { z } from 'zod';
import { createHash } from 'node:crypto';
import { translateCanvasLabels } from '@ga10/shared';
import type { CanvasState, Datasource, ParameterDef } from '@ga10/shared';
import { NotFoundError, ValidationError } from '@/server/http/errors';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { safeGetMessages } from '@/server/reports/locale-messages';
import { generatePdfBuffer } from '@/server/reports/engine/frontend-engine';
import { resolveDatasource } from '@/server/reports/datasource-resolver';
import { buildParamsValidator } from '@/server/reports/params-validator';
import { storage } from '@/server/storage/storage';
import { isParamsMap } from '@/server/reports/params-shape';

// Service layer for PUBLIC (unauthenticated) report generation. Kept separate
// from `report-generate.service.ts` so the public route's dependency surface
// stays free of the BullMQ queue (public generation is always synchronous via
// the frontend engine).

export interface PublicReportConfig {
  isPublic: boolean;
  paramsLocked?: boolean;
  showWatermark?: boolean;
  requireCaptcha?: boolean;
  hiddenFields?: string[];
  rateLimitPerIp?: number;
  globalRateLimit?: number;
  expiresAt?: string;
}

export interface GeneratePublicReportInput {
  templateId: string;
  params: Record<string, unknown>;
  captchaToken?: string;
  ip: string;
}

export interface PublicReportRender {
  buffer: Buffer;
  hash: string;
  slug: string;
}

// Default watermark text. NOTE: this is server-only output baked into the PDF;
// it is not rendered through a React component, so next-intl's useTranslations
// is unavailable here. A future improvement is to resolve the visitor's locale
// (Accept-Language) and look up a `reports.public.watermark` message; until
// then this constant matches the Spanish copy used elsewhere in the module.
const WATERMARK_TEXT = 'Copia no oficial';

/**
 * Verify a captcha token server-side.
 *
 * STUB: there is currently no captcha provider (reCAPTCHA / hCaptcha / Turnstile)
 * wired into the repo. This minimal gate only asserts the token is non-empty.
 * A production implementation MUST replace the body with a call to the provider's
 * siteverify endpoint (using a server-side secret) and return false on failure.
 */
async function verifyCaptcha(token: string | undefined): Promise<boolean> {
  return typeof token === 'string' && token.trim().length > 0;
}

// Remove canvas elements whose id is in `hiddenFields` so they never reach the
// engine and therefore never appear in the output PDF. Returns a new canvas
// (the original version snapshot is left untouched).
function stripHiddenElements(canvas: CanvasState, hiddenFields: string[]): CanvasState {
  if (hiddenFields.length === 0) return canvas;
  const hidden = new Set(hiddenFields);
  return {
    ...canvas,
    pages: canvas.pages.map((page) => ({
      ...page,
      elements: page.elements.filter((el) => !hidden.has(el.id)),
    })),
  };
}

function getParamsForDs(params: Record<string, unknown>, dsId: string): Record<string, unknown> {
  if (isParamsMap(params)) return (params[dsId] as Record<string, unknown>) ?? {};
  return params;
}

/**
 * Render a published, public-config-enabled template to a PDF buffer. Enforces
 * the per-template public policy (captcha, rate limits, expiry, hidden fields,
 * watermark) and persists a GeneratedReport history row + storage object.
 * Throws `NotFoundError` / `ValidationError` / `TooManyRequestsError`; rate-limit
 * consumption is performed here so the policy lives with the render.
 */
export async function generatePublicReport(input: GeneratePublicReportInput): Promise<PublicReportRender> {
  const { ip } = input;

  const template = await prisma.reportTemplate.findFirst({
    where: { id: input.templateId, isPublished: true },
    include: { versions: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  if (!template) throw new NotFoundError('template_not_found');

  const publicConfig = (template.publicConfig as unknown as PublicReportConfig | null) ?? null;
  if (!publicConfig?.isPublic) throw new NotFoundError('not_public');

  if (publicConfig.expiresAt && new Date(publicConfig.expiresAt) < new Date()) {
    throw new NotFoundError('report_expired');
  }

  // Captcha gate: when the template requires a captcha, a valid token must be
  // present and verify server-side. Checked before any data resolution or
  // rate-limit consumption so a missing token is a cheap 400.
  if (publicConfig.requireCaptcha) {
    const ok = await verifyCaptcha(input.captchaToken);
    if (!ok) throw new ValidationError({ code: 'captcha_required' });
  }

  // Rate limit by IP
  const ipLimit = publicConfig.rateLimitPerIp ?? 10;
  await consumeRateLimit(redis, { name: `pub-gen:${template.slug}`, points: ipLimit, duration: 3600 }, ip);

  // Global rate limit
  const globalLimit = publicConfig.globalRateLimit ?? Number(process.env.MAX_PUBLIC_REPORTS_PER_HOUR ?? 100);
  await consumeRateLimit(redis, { name: `pub-gen-global:${template.slug}`, points: globalLimit, duration: 3600 }, 'global');

  const version = template.versions[0];
  if (!version) throw new NotFoundError('no_template_version');

  const incomingParams = publicConfig.paramsLocked ? {} : input.params;

  // §22.2: validate incoming params against the template's declared parameters
  // BEFORE resolving any datasource. Accepts both flat `{ key: val }` and a
  // ParamsMap `{ dsId: { key: val } }` (each slice is validated). `parameters`
  // is a Prisma Json column.
  // Decoupling: params + datasources come from the published snapshot too (the
  // canvas already did), falling back to the draft for older audit rows that
  // predate the full-snapshot columns.
  const paramDefs = ((version.parameters as unknown as ParameterDef[] | null) ?? (template.parameters as unknown as ParameterDef[])) ?? [];
  const paramsValidator = buildParamsValidator(paramDefs);
  try {
    if (isParamsMap(incomingParams)) {
      for (const slice of Object.values(incomingParams)) paramsValidator.parse(slice);
    } else {
      paramsValidator.parse(incomingParams);
    }
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_params', issues: e.issues });
    throw e;
  }

  const datasources = ((version.datasources as unknown as Datasource[] | null) ?? (template.datasources as unknown as Datasource[])) ?? [];
  const resolvedData: Record<string, unknown[]> = {};
  // NOTE (A-1 interaction): public generation resolves datasources under a
  // `public:<ip>` identity, which fail-closed RLS treats as having no office
  // scope (it sees no office-scoped rows). Public templates must therefore
  // use non-office-scoped / portable datasources until a service-account
  // identity is wired (tracked separately in task A-5).
  for (const ds of datasources) {
    resolvedData[ds.id] = await resolveDatasource(ds, getParamsForDs(incomingParams, ds.id), `public:${ip}`);
  }

  // Strip elements the owner marked as hidden for the public surface so they
  // never reach the engine / output PDF.
  const rawCanvas = version.canvasJson as unknown as CanvasState;
  const strippedCanvas = stripHiddenElements(rawCanvas, publicConfig.hiddenFields ?? []);
  // Resolve authored labels that are i18n keys against the visitor's locale
  // (Accept-Language, resolved by next-intl's request config); normal text and
  // {{data tokens}} pass through unchanged.
  const canvas = translateCanvasLabels(strippedCanvas, await safeGetMessages());
  const buffer = await generatePdfBuffer(canvas, resolvedData, {
    watermark: publicConfig.showWatermark ? WATERMARK_TEXT : undefined,
  });
  const hash = createHash('sha256').update(buffer).digest('hex');

  const generatedReport = await prisma.generatedReport.create({
    data: {
      templateId: template.id,
      status: 'done',
      params: input.params as never,
      output: 'pdf',
      engine: 'frontend',
      requestedBy: `public:${ip}`,
      fileSize: buffer.length,
      hash,
      pageCount: canvas.pages.length,
    },
  });

  // P0-7: upload the generated buffer to object storage, then record filePath
  // only after a successful put so later /download resolves a real object.
  const s3Key = `reports/${generatedReport.id}.pdf`;
  await storage.put(s3Key, buffer, 'application/pdf');
  await prisma.generatedReport.update({ where: { id: generatedReport.id }, data: { filePath: s3Key } });

  return { buffer, hash, slug: template.slug };
}
