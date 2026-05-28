/**
 * AI Suggestions service — 3 alternative translations
 * (formal / neutral / colloquial) for a key + target lang. No DB writes.
 */
import 'server-only';
import type { RequestContext } from '@/server/http/context';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { callAnthropic, getAppContext } from './anthropic-client';
import { suggestionsPrompt } from './prompts';
import { loadGlossaryForLang } from './glossary-prompt-helper';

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

interface SuggestRaw {
  formal: SuggestionVariant;
  neutral: SuggestionVariant;
  colloquial: SuggestionVariant;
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
    const glossary = await loadGlossaryForLang(this.ctx.prisma, targetLang.code);
    const { system, user } = suggestionsPrompt({
      keyPath: key.keyPath,
      description: key.description ?? null,
      sourceValue,
      sourceLang: baseLang.code,
      targetLang: targetLang.code,
      appContext,
      glossary,
    });
    const out = await callAnthropic<SuggestRaw>({
      prisma: this.ctx.prisma,
      system,
      user,
      temperature: 0.7,
      maxTokens: 768,
    });
    if (!out.json) throw new BadRequestError('ai_parse_failed');
    return {
      formal: out.json.formal,
      neutral: out.json.neutral,
      colloquial: out.json.colloquial,
      model: out.model,
    };
  }
}
