/**
 * AI Suggestions service — 3 alternative translations
 * (formal / neutral / colloquial) for a key + target lang. No DB writes.
 */
import 'server-only';
import type { RequestContext } from '@/server/http/context';
import { z } from 'zod';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { getAppContext } from './ai-client';
import { callAiJson } from './call-ai-json';
import { suggestionsPrompt } from './prompts';

const VariantSchema = z.object({
  translation: z.string(),
  confidence: z.coerce.number(),
  notes: z.string().optional(),
});

const SuggestRawSchema = z.object({
  formal: VariantSchema,
  neutral: VariantSchema,
  colloquial: VariantSchema,
});

export interface SuggestInput {
  keyId: string;
  targetLang: string;
}

export interface SuggestionVariant {
  translation: string;
  confidence: number;
  notes: string;
}

export interface SuggestResult {
  formal: SuggestionVariant;
  neutral: SuggestionVariant;
  colloquial: SuggestionVariant;
  model: string;
}

export class SuggestService {
  constructor(private ctx: RequestContext) {}

  async suggest(input: SuggestInput): Promise<SuggestResult> {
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

    const sourceValue = key.values.find((v) => v.languageId === baseLang.id)?.value;
    if (!sourceValue) throw new BadRequestError('source_value_missing');

    const appContext = await getAppContext(this.ctx.prisma);
    const { system, user } = suggestionsPrompt({
      keyPath: key.keyPath,
      description: key.description ?? null,
      sourceValue,
      sourceLang: baseLang.code,
      targetLang: targetLang.code,
      appContext,
    });
    const out = await callAiJson(
      {
        prisma: this.ctx.prisma,
        promptName: 'suggestions',
        system,
        user,
        temperature: 0.7,
        maxTokens: 768,
      },
      SuggestRawSchema,
    );
    const norm = (v: {
      translation: string;
      confidence: number;
      notes?: string;
    }): SuggestionVariant => ({
      translation: v.translation,
      confidence: v.confidence,
      notes: v.notes ?? '',
    });
    return {
      formal: norm(out.data.formal),
      neutral: norm(out.data.neutral),
      colloquial: norm(out.data.colloquial),
      model: out.model,
    };
  }
}
