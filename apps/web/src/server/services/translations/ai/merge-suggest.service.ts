/**
 * AI Smart-Merge suggest — called during the Import wizard Step 2 to detect
 * likely near-duplicate keys between the incoming set and the existing DB.
 * Synchronous; no DB writes.
 */
import 'server-only';
import type { RequestContext } from '@/server/http/context';
import { callAnthropic, getAppContext } from './anthropic-client';
import { mergeSuggestPrompt } from './prompts';

export interface MergePair {
  incoming: string;
  existing: string;
  confidence: number;
  rationale: string;
}

interface MergeRaw {
  pairs: MergePair[];
}

export class MergeSuggestService {
  constructor(private ctx: RequestContext) {}

  async suggest(input: {
    incoming: Array<{ keyPath: string; value: string }>;
    /** When omitted, the base lang values for every existing key are loaded. */
    existing?: Array<{ keyPath: string; value: string }>;
  }): Promise<{ pairs: MergePair[]; model: string }> {
    if (input.incoming.length === 0) return { pairs: [], model: 'n/a' };

    let existing = input.existing;
    if (!existing) {
      const baseLang = await this.ctx.prisma.translation_language.findFirst({
        where: { isBase: true },
      });
      if (!baseLang) return { pairs: [], model: 'n/a' };
      const rows = await this.ctx.prisma.translation_value.findMany({
        where: { languageId: baseLang.id },
        include: { key: { select: { keyPath: true } } },
        take: 500,
      });
      existing = rows.map((r) => ({ keyPath: r.key.keyPath, value: r.value }));
    }
    const appContext = await getAppContext(this.ctx.prisma);
    const { system, user } = mergeSuggestPrompt({
      appContext,
      incoming: input.incoming.slice(0, 200),
      existing: existing.slice(0, 500),
    });
    const out = await callAnthropic<MergeRaw>({
      prisma: this.ctx.prisma,
      system,
      user,
      temperature: 0.2,
      maxTokens: 1500,
    });
    return { pairs: out.json?.pairs ?? [], model: out.model };
  }
}
