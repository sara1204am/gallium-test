/**
 * POST /api/form-engine/services/[serviceId]/translate
 *
 * AI-powered service label translation. Translates the service `name`,
 * `tabLabel` and `description` from the project default language into every
 * other project language, and persists the resulting i18n maps.
 *
 * Wired to FE-7's single-string translate surface (P-FE-3, `feAiComplete`).
 *
 * Casbin: form-engine / author
 * Ported from casper-zn45 POST /projects/:id/services/:id/translate.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  getService,
  getProjectForTranslate,
  updateServiceService,
} from '@/server/services/form-engine/authoring.service';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
} from '@/server/ai/prompts/fe-translate-text';
import { requireFeAuth, isAuthError } from '../../../_helpers/fe-auth';
import { feAiComplete, stripFence } from '../../../ai/_helpers/fe-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Translate a single string into every target language. Empty input → null. */
async function translateField(
  ctx: Parameters<typeof feAiComplete>[0],
  text: string | null | undefined,
  sourceLanguage: string,
  targetLanguages: string[],
  context: string,
): Promise<Record<string, string> | null> {
  if (!text || !text.trim() || targetLanguages.length === 0) return null;
  const rawText = await feAiComplete(ctx, {
    system: systemPrompt,
    user: userPrompt({ text, sourceLanguage, targetLanguages, context }),
    promptId: 'P-FE-3',
    feature: 'service-translate',
    maxTokens: 500,
  });
  const parsed: unknown = JSON.parse(stripFence(rawText));
  const map = outputSchema.parse(parsed);
  // Keep the source-language value alongside the translations.
  return { [sourceLanguage]: text, ...map };
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ serviceId: string }> },
) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { serviceId } = await context.params;
    const { project } = await getProjectForTranslate(ctx);
    const service = await getService(ctx, serviceId);

    const sourceLanguage = project?.defaultLanguage ?? 'en';
    const targetLanguages = (project?.languages ?? ['en']).filter(
      (l) => l !== sourceLanguage,
    );

    const [nameI18n, tabLabelI18n, descriptionI18n] = await Promise.all([
      translateField(ctx, service.name, sourceLanguage, targetLanguages, 'service name'),
      translateField(ctx, service.tabLabel, sourceLanguage, targetLanguages, 'service tab label'),
      translateField(ctx, service.description, sourceLanguage, targetLanguages, 'service description'),
    ]);

    await updateServiceService(ctx, serviceId, {
      ...(nameI18n ? { nameI18n } : {}),
      ...(tabLabelI18n ? { tabLabelI18n } : {}),
      ...(descriptionI18n ? { descriptionI18n } : {}),
    });

    return json({ ok: true, nameI18n, tabLabelI18n, descriptionI18n });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/services/[serviceId]/translate');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
