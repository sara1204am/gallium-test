/**
 * AI generate-translation service.
 *
 * Two entry points:
 *   - `generateOneSync` — synchronous; called from the EditPanel "Generate
 *     with AI" button for an individual lang-tab. Persists the new value as
 *     DRAFT with `isAiGenerated = true` and an `AI_GENERATED` history row.
 *   - `generateOnly` — pure prompt call without persistence. Used by the
 *     batch job (`generate-translations`) which stages results in Redis for
 *     bulk review.
 */
import 'server-only';
import type { RequestContext } from '@/server/http/context';
import { z } from 'zod';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { getAppContext } from './ai-client';
import { callAiJson } from './call-ai-json';
import { translatePrompt } from './prompts';
import { LOW_CONFIDENCE_THRESHOLD } from './ai-thresholds';

const TranslateRawSchema = z.object({
  translation: z.string(),
  confidence: z.coerce.number().optional(),
  notes: z.string().optional(),
});

export interface GenerateOneInput {
  keyId: string;
  targetLang: string;
}

export interface GeneratedTranslation {
  translation: string;
  confidence: number;
  notes: string;
}

export class GenerateService {
  constructor(private ctx: RequestContext) {}

  /** Pure prompt call — no DB writes. */
  async generateOnly(input: GenerateOneInput): Promise<GeneratedTranslation & { model: string }> {
    const key = await this.ctx.prisma.translation_key.findUnique({
      where: { id: input.keyId },
      include: { values: { include: { language: true } } },
    });
    if (!key) throw new NotFoundError('translation_key_not_found');

    const baseLang = await this.ctx.prisma.translation_language.findFirst({
      where: { isBase: true },
    });
    if (!baseLang) throw new BadRequestError('base_lang_missing');
    const targetLang = await this.ctx.prisma.translation_language.findUnique({
      where: { code: input.targetLang },
    });
    if (!targetLang) throw new NotFoundError('target_lang_not_found');
    if (targetLang.code === baseLang.code) throw new BadRequestError('cannot_translate_to_base');

    const sourceValue = key.values.find((v) => v.languageId === baseLang.id)?.value;
    if (!sourceValue) throw new BadRequestError('source_value_missing');

    const appContext = await getAppContext(this.ctx.prisma);
    const { system, user } = translatePrompt({
      keyPath: key.keyPath,
      description: key.description ?? null,
      sourceValue,
      sourceLang: baseLang.code,
      targetLang: targetLang.code,
      appContext,
    });
    const result = await callAiJson(
      {
        prisma: this.ctx.prisma,
        promptName: 'translate',
        system,
        user,
        temperature: 0.4,
        maxTokens: 512,
      },
      TranslateRawSchema,
    );
    return {
      translation: result.data.translation,
      confidence: Number(result.data.confidence ?? 0),
      notes: result.data.notes ?? '',
      model: result.model,
    };
  }

  /** Generate + persist as DRAFT + write AI_GENERATED history row. */
  async generateOneSync(input: GenerateOneInput) {
    const out = await this.generateOnly(input);
    const targetLang = await this.ctx.prisma.translation_language.findUnique({
      where: { code: input.targetLang },
    });
    if (!targetLang) throw new NotFoundError('target_lang_not_found');
    const userId = this.ctx.user?.id ?? 'system';

    await this.ctx.prisma.$transaction(async (tx) => {
      const prior = await tx.translation_value.findUnique({
        where: { keyId_languageId: { keyId: input.keyId, languageId: targetLang.id } },
      });
      await tx.translation_value.upsert({
        where: { keyId_languageId: { keyId: input.keyId, languageId: targetLang.id } },
        create: {
          keyId: input.keyId,
          languageId: targetLang.id,
          value: out.translation,
          status: 'DRAFT',
          isAiGenerated: true,
          aiConfidence: out.confidence,
          aiModel: out.model,
          needsReview: out.confidence < LOW_CONFIDENCE_THRESHOLD,
        },
        update: {
          value: out.translation,
          status: 'DRAFT',
          isAiGenerated: true,
          aiConfidence: out.confidence,
          aiModel: out.model,
          needsReview: out.confidence < LOW_CONFIDENCE_THRESHOLD,
        },
      });
      await tx.translation_change.create({
        data: {
          keyId: input.keyId,
          languageId: targetLang.id,
          previousValue: prior?.value ?? null,
          newValue: out.translation,
          changedBy: userId,
          changeType: 'AI_GENERATED',
          metadata: {
            source: 'ai_generate_one',
            confidence: out.confidence,
            model: out.model,
            notes: out.notes,
          },
        },
      });
    });
    return out;
  }
}
