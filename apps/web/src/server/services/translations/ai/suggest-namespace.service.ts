/**
 * AI namespace-suggestion service — synchronous. Used by the EditPanel
 * `NamespaceSuggestion` chip on keyPath change (debounced 600ms).
 */
import 'server-only';
import type { RequestContext } from '@/server/http/context';
import { callAnthropic, getAppContext } from './anthropic-client';
import { namespaceSuggestionPrompt } from './prompts';

export interface NamespaceSuggestion {
  namespace: string;
  confidence: number;
  reasoning: string;
}

interface NamespaceRaw {
  suggestions: NamespaceSuggestion[];
}

export class SuggestNamespaceService {
  constructor(private ctx: RequestContext) {}

  async suggest(input: {
    keyPath: string;
    value: string;
  }): Promise<{ suggestions: NamespaceSuggestion[]; model: string }> {
    const appContext = await getAppContext(this.ctx.prisma);
    const existing = await this.ctx.prisma.translation_key.findMany({
      select: { keyPath: true },
      take: 200,
    });
    const namespaces = Array.from(
      new Set(
        existing.map((e) => {
          const i = e.keyPath.indexOf('.');
          return i === -1 ? e.keyPath : e.keyPath.slice(0, i);
        }),
      ),
    ).sort();
    const { system, user } = namespaceSuggestionPrompt({
      appContext,
      keyPath: input.keyPath,
      value: input.value,
      existingNamespaces: namespaces,
    });
    const out = await callAnthropic<NamespaceRaw>({
      prisma: this.ctx.prisma,
      system,
      user,
      temperature: 0.2,
      maxTokens: 384,
    });
    return {
      suggestions: (out.json?.suggestions ?? []).slice(0, 3),
      model: out.model,
    };
  }
}
