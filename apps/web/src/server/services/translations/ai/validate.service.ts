/**
 * AI Validate service — runs the model on a single key's values across all
 * active languages and returns a Message list. No DB writes.
 */
import 'server-only';
import type { RequestContext } from '@/server/http/context';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { callAnthropic, getAppContext } from './anthropic-client';
import { validatePrompt } from './prompts';

export type ValidateSeverity = 'error' | 'warn' | 'info';

export interface ValidateMessage {
  severity: ValidateSeverity;
  message: string;
  lang?: string;
  suggestion?: string;
}

export interface ValidateResult {
  messages: ValidateMessage[];
  model: string;
}

interface ValidateRaw {
  messages: ValidateMessage[];
}

export class ValidateService {
  constructor(private ctx: RequestContext) {}

  async validate(input: { keyId: string }): Promise<ValidateResult> {
    const key = await this.ctx.prisma.translation_key.findUnique({
      where: { id: input.keyId },
      include: { values: { include: { language: true } } },
    });
    if (!key) throw new NotFoundError('translation_key_not_found');
    const values: Record<string, string> = {};
    for (const v of key.values) {
      if (v.language.isActive) values[v.language.code] = v.value;
    }
    if (Object.keys(values).length < 2) {
      throw new BadRequestError('not_enough_values_to_validate');
    }
    const appContext = await getAppContext(this.ctx.prisma);
    const { system, user } = validatePrompt({
      keyPath: key.keyPath,
      description: key.description ?? null,
      values,
      appContext,
    });
    const out = await callAnthropic<ValidateRaw>({
      prisma: this.ctx.prisma,
      system,
      user,
      temperature: 0.2,
      maxTokens: 1024,
    });
    return {
      messages: out.json?.messages ?? [],
      model: out.model,
    };
  }
}
