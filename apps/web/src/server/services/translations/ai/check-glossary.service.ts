/**
 * AI glossary-consistency check — synchronous. Walks every active lang's
 * values and asks the model whether mandatory glossary terms are translated
 * consistently. Runs cleanly on zero glossary entries (returns empty result).
 *
 * Glossary management UI lands in Phase 4 — this service is wired now so the
 * AI Checks dropdown menu can disable the entry until entries exist.
 */
import 'server-only';
import type { Prisma } from '@prisma/client';
import type { RequestContext } from '@/server/http/context';
import { callAnthropic, getAppContext } from './anthropic-client';
import { glossaryCheckPrompt } from './prompts';

export interface GlossaryDeviation {
  term: string;
  expected: string;
  found: string;
  severity: 'error' | 'warn';
  keyPath: string;
  lang: string;
}

export interface GlossaryCheckResult {
  deviations: GlossaryDeviation[];
  totalEntries: number;
  reportId: string;
}

interface GlossaryRaw {
  deviations: Array<Omit<GlossaryDeviation, 'keyPath' | 'lang'>>;
}

export class CheckGlossaryService {
  constructor(private ctx: RequestContext) {}

  async run(): Promise<GlossaryCheckResult> {
    const entries = await this.ctx.prisma.translation_glossary_entry.findMany({
      include: { translations: { include: { language: true } } },
    });
    if (entries.length === 0) {
      const report = await this.ctx.prisma.translation_ai_report.create({
        data: {
          checkType: 'glossary',
          results: { deviations: [] },
          summary: { totalIssues: 0, glossaryEmpty: true },
          ranBy: this.ctx.user?.id ?? null,
        },
      });
      return { deviations: [], totalEntries: 0, reportId: report.id };
    }
    const appContext = await getAppContext(this.ctx.prisma);
    const langs = await this.ctx.prisma.translation_language.findMany({
      where: { isActive: true },
    });
    const deviations: GlossaryDeviation[] = [];

    for (const lang of langs) {
      // Build the lang-specific glossary view.
      const langGlossary = entries
        .map((e) => {
          const t = e.translations.find((tr) => tr.languageId === lang.id);
          if (!t) return null;
          return { term: e.term, translation: t.value, isMandatory: e.isMandatory };
        })
        .filter((x): x is { term: string; translation: string; isMandatory: boolean } => x !== null);
      if (langGlossary.length === 0) continue;

      // Scan a bounded sample (200) per lang to stay within token budgets.
      const values = await this.ctx.prisma.translation_value.findMany({
        where: { languageId: lang.id, status: { not: undefined } },
        include: { key: true },
        take: 200,
      });

      for (const v of values) {
        const { system, user } = glossaryCheckPrompt({
          appContext,
          value: v.value,
          lang: lang.code,
          glossaryEntries: langGlossary,
        });
        const out = await callAnthropic<GlossaryRaw>({
          prisma: this.ctx.prisma,
          system,
          user,
          temperature: 0.1,
          maxTokens: 512,
        });
        for (const d of out.json?.deviations ?? []) {
          deviations.push({ ...d, keyPath: v.key.keyPath, lang: lang.code });
        }
      }
    }

    const report = await this.ctx.prisma.translation_ai_report.create({
      data: {
        checkType: 'glossary',
        results: { deviations } as unknown as Prisma.InputJsonValue,
        summary: { totalIssues: deviations.length, totalEntries: entries.length },
        ranBy: this.ctx.user?.id ?? null,
      },
    });
    return { deviations, totalEntries: entries.length, reportId: report.id };
  }
}
