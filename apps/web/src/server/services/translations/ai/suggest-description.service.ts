/**
 * AI description-suggestion service — synchronous. Used by the EditPanel
 * `DescriptionSuggestion` chip when the user creates a key with an empty
 * description.
 */
import 'server-only';
import type { RequestContext } from '@/server/http/context';
import { callAnthropic, getAppContext } from './anthropic-client';
import { descriptionSuggestionPrompt } from './prompts';

interface DescriptionRaw {
  description: string;
}

export class SuggestDescriptionService {
  constructor(private ctx: RequestContext) {}

  async suggest(input: { keyPath: string; value: string }): Promise<{ description: string; model: string }> {
    const appContext = await getAppContext(this.ctx.prisma);
    const { system, user } = descriptionSuggestionPrompt({
      appContext,
      keyPath: input.keyPath,
      value: input.value,
    });
    const out = await callAnthropic<DescriptionRaw>({
      prisma: this.ctx.prisma,
      system,
      user,
      temperature: 0.3,
      maxTokens: 256,
    });
    return { description: out.json?.description ?? '', model: out.model };
  }
}
