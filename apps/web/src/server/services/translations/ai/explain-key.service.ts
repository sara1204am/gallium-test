/**
 * AI explain-key service — synchronous. Returns ephemeral output for the
 * EditPanel ExplainKeyOverlay (no persistence).
 */
import 'server-only';
import type { RequestContext } from '@/server/http/context';
import { NotFoundError } from '@/server/http/errors';
import { callAnthropic, getAppContext } from './anthropic-client';
import { explainKeyPrompt } from './prompts';

interface ExplainRaw {
  probableLocation: string;
  toneGuidance: string;
  translationNotes: string;
}

export class ExplainKeyService {
  constructor(private ctx: RequestContext) {}

  async explain(input: { keyId: string }): Promise<ExplainRaw & { siblings: string[]; model: string }> {
    const key = await this.ctx.prisma.translation_key.findUnique({
      where: { id: input.keyId },
      include: { values: { include: { language: true } } },
    });
    if (!key) throw new NotFoundError('translation_key_not_found');
    const baseLang = await this.ctx.prisma.translation_language.findFirst({
      where: { isBase: true },
    });
    const baseValue = baseLang
      ? key.values.find((v) => v.languageId === baseLang.id)?.value ?? ''
      : '';

    const namespace = key.keyPath.includes('.')
      ? key.keyPath.slice(0, key.keyPath.lastIndexOf('.'))
      : key.keyPath;
    const siblings = await this.ctx.prisma.translation_key.findMany({
      where: {
        keyPath: { startsWith: `${namespace}.` },
        id: { not: key.id },
      },
      include: {
        values: {
          where: baseLang ? { languageId: baseLang.id } : undefined,
          take: 1,
        },
      },
      take: 8,
    });

    const appContext = await getAppContext(this.ctx.prisma);
    const { system, user } = explainKeyPrompt({
      appContext,
      keyPath: key.keyPath,
      description: key.description ?? null,
      value: baseValue,
      siblings: siblings.map((s) => ({
        keyPath: s.keyPath,
        value: s.values[0]?.value ?? '',
      })),
    });
    const out = await callAnthropic<ExplainRaw>({
      prisma: this.ctx.prisma,
      system,
      user,
      temperature: 0.3,
      maxTokens: 512,
    });
    return {
      probableLocation: out.json?.probableLocation ?? '',
      toneGuidance: out.json?.toneGuidance ?? '',
      translationNotes: out.json?.translationNotes ?? '',
      siblings: siblings.map((s) => s.keyPath),
      model: out.model,
    };
  }
}
