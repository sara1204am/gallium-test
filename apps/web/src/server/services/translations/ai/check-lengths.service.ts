/**
 * AI length-check service — synchronous (no BullMQ). Walks all keys, compares
 * each translation's length ratio against the base lang, and infers the UI
 * type via a single batched AI call (caches `inferredUiType` on
 * `translation_key.metadata`).
 *
 * Ratio thresholds per FR-AI-04:
 *   button:  warn at 1.3, error at 1.6
 *   label:   warn at 1.4, error at 1.8
 *   tab:     warn at 1.3, error at 1.6
 *   heading: warn at 1.5, error at 2.0
 *   body:    warn at 1.7, error at 2.5
 */
import 'server-only';
import type { Prisma } from '@prisma/client';
import type { RequestContext } from '@/server/http/context';
import { callAnthropic, getAppContext } from './anthropic-client';
import { lengthCheckPrompt } from './prompts';

export type UiType = 'button' | 'label' | 'tab' | 'heading' | 'body';

interface LengthInferenceRaw {
  inferredUiType: UiType;
  maxRatio: number;
}

const RATIO_LIMITS: Record<UiType, { warn: number; error: number }> = {
  button: { warn: 1.3, error: 1.6 },
  label: { warn: 1.4, error: 1.8 },
  tab: { warn: 1.3, error: 1.6 },
  heading: { warn: 1.5, error: 2.0 },
  body: { warn: 1.7, error: 2.5 },
};

export interface LengthIssue {
  keyPath: string;
  keyId: string;
  lang: string;
  ratio: number;
  severity: 'warn' | 'error';
  inferredUiType: UiType;
}

export interface LengthCheckResult {
  issues: LengthIssue[];
  totalAnalyzed: number;
  reportId: string;
}

export class CheckLengthsService {
  constructor(private ctx: RequestContext) {}

  /** Infer UI type for a single key value via the model. Caches on key.metadata. */
  async inferUiType(keyId: string): Promise<UiType> {
    const key = await this.ctx.prisma.translation_key.findUnique({ where: { id: keyId } });
    if (!key) return 'body';
    const metadata = (key.metadata ?? {}) as { inferredUiType?: UiType };
    if (metadata.inferredUiType) return metadata.inferredUiType;
    const baseLang = await this.ctx.prisma.translation_language.findFirst({
      where: { isBase: true },
    });
    if (!baseLang) return 'body';
    const baseValue = await this.ctx.prisma.translation_value.findUnique({
      where: { keyId_languageId: { keyId, languageId: baseLang.id } },
    });
    if (!baseValue?.value) return 'body';
    const appContext = await getAppContext(this.ctx.prisma);
    const { system, user } = lengthCheckPrompt({
      appContext,
      keyPath: key.keyPath,
      value: baseValue.value,
    });
    const out = await callAnthropic<LengthInferenceRaw>({
      prisma: this.ctx.prisma,
      system,
      user,
      temperature: 0.1,
      maxTokens: 128,
    });
    const inferred = out.json?.inferredUiType ?? 'body';
    await this.ctx.prisma.translation_key.update({
      where: { id: keyId },
      data: {
        metadata: { ...metadata, inferredUiType: inferred },
      },
    });
    return inferred;
  }

  /** Batched check across every key — compares ratios vs base. */
  async run(): Promise<LengthCheckResult> {
    const baseLang = await this.ctx.prisma.translation_language.findFirst({
      where: { isBase: true },
    });
    if (!baseLang) {
      const report = await this.ctx.prisma.translation_ai_report.create({
        data: {
          checkType: 'lengths',
          results: { issues: [] } as unknown as Prisma.InputJsonValue,
          summary: { totalIssues: 0 },
        },
      });
      return { issues: [], totalAnalyzed: 0, reportId: report.id };
    }
    const keys = await this.ctx.prisma.translation_key.findMany({
      where: { isOrphaned: false },
      include: {
        values: { include: { language: true } },
      },
    });
    const issues: LengthIssue[] = [];
    let analyzed = 0;
    for (const k of keys) {
      const base = k.values.find((v) => v.languageId === baseLang.id);
      if (!base || !base.value) continue;
      const metadata = (k.metadata ?? {}) as { inferredUiType?: UiType };
      const uiType = metadata.inferredUiType ?? 'body';
      const limits = RATIO_LIMITS[uiType];
      for (const v of k.values) {
        if (v.languageId === baseLang.id) continue;
        if (!v.language.isActive) continue;
        if (!v.value) continue;
        analyzed += 1;
        const ratio = v.value.length / Math.max(1, base.value.length);
        let severity: 'warn' | 'error' | null = null;
        if (ratio >= limits.error) severity = 'error';
        else if (ratio >= limits.warn) severity = 'warn';
        if (severity) {
          issues.push({
            keyPath: k.keyPath,
            keyId: k.id,
            lang: v.language.code,
            ratio: Math.round(ratio * 100) / 100,
            severity,
            inferredUiType: uiType,
          });
        }
      }
    }
    const report = await this.ctx.prisma.translation_ai_report.create({
      data: {
        checkType: 'lengths',
        results: { issues } as unknown as Prisma.InputJsonValue,
        summary: {
          totalIssues: issues.length,
          totalAnalyzed: analyzed,
          byCategory: {
            error: issues.filter((i) => i.severity === 'error').length,
            warn: issues.filter((i) => i.severity === 'warn').length,
          },
        },
        ranBy: this.ctx.user?.id ?? null,
      },
    });
    return { issues, totalAnalyzed: analyzed, reportId: report.id };
  }
}
