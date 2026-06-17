// AI: propose a form schema from a source document's text. Migrates the legacy
// "document → form schema" analyzer. Returns a generic field list the form-engine
// authoring UI can use as a starting point (not auto-applied).
import { z } from 'zod';
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { llm } from '../ai/client';

export const suggestedFieldSchema = z.object({
  name: z.string(),
  label: z.string(),
  type: z.enum(['text', 'textarea', 'number', 'date', 'select', 'checkbox', 'email', 'phone']),
  required: z.boolean().default(false),
  options: z.array(z.string()).optional(),
});
export const suggestedFormSchema = z.object({
  title: z.string(),
  fields: z.array(suggestedFieldSchema).max(100),
});
export type SuggestedForm = z.infer<typeof suggestedFormSchema>;

const SYSTEM = [
  'You are a form designer. Given the plain text of a document (a paper form, survey, or intake sheet),',
  'propose a structured digital form schema. Output ONLY JSON matching:',
  '{ "title": string, "fields": [ { "name": string (snake_case), "label": string,',
  '"type": "text|textarea|number|date|select|checkbox|email|phone", "required": boolean,',
  '"options"?: string[] (only for select) } ] }.',
  'Infer field types from labels. Do not invent fields not implied by the document.',
].join(' ');

function tryJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function suggestFormSchemaService(
  ctx: RequestContext,
  documentText: string,
  language?: string,
): Promise<SuggestedForm> {
  if (!(await enforce(ctx.user?.roles ?? [], 'ai:*', 'read'))) throw new ForbiddenError('ai_read_denied');
  if (!documentText.trim()) throw new BadRequestError('empty_document');

  const t0 = Date.now();
  const user = `Language: ${language ?? 'en'}\n\nDocument text:\n${documentText.slice(0, 20000)}`;
  const result = await llm().complete({ system: SYSTEM, user, json: true });

  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: 'doc-to-form',
        model: result.model,
        inputTokens: result.usage?.inputTokens ?? 0,
        outputTokens: result.usage?.outputTokens ?? 0,
        durationMs: Date.now() - t0,
        status: 'ok',
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'doc-to-form: prompt log write failed'));

  const parsed = tryJson(result.text);
  const validated = suggestedFormSchema.safeParse(parsed);
  if (!validated.success) {
    ctx.logger.warn({ preview: result.text.slice(0, 400) }, 'doc-to-form: invalid AI response');
    throw new BadRequestError('ai_invalid_response');
  }
  return validated.data;
}
