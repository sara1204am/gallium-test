import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { env } from '@/server/env';
import { prisma } from '@/server/prisma';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { createProviderClient, hasProviderKey } from '@/server/ai/client';
import { aiEnv } from '@/server/ai/env';
import { REPORTABLE_MODELS, ALLOWED_RELATIONS_PATHS } from '@/server/reports/reportable-schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const suggestRelationsSchema = z.object({
  models: z.array(z.string().min(1)).min(1),
});

const SYSTEM_PROMPT = `You are a database relation path suggester.
Your task is to analyze user-selected models and suggest relation paths that connect them.
You must ONLY suggest relations that exist in the authorized relation path whitelist.

Authorized relation paths:
- beneficiary can connect to office: ["beneficiary", "office"]
- dms can connect to user: ["dms", "user"]

You must respond ONLY with a JSON object of this structure:
{
  "relations": [["fromModel", "toModel"]]
}
Do NOT include any markdown code blocks, formatting, or explanatory text. Respond with raw JSON only.`;

export const POST = withAuth(async ({ req, claims }) => {
  if (!env.FEATURE_DYNAMIC_QUERY_BUILDER) {
    throw new NotFoundError('dynamic_query_builder_disabled');
  }
  if (!(await enforce(claims.roles, 'report:*', 'read'))) {
    throw new ForbiddenError('report_read_denied');
  }

  // 1. Rate limiting
  await checkAiUserRate(claims.sub);

  const rawBody = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });

  const parsed = suggestRelationsSchema.parse(rawBody);

  // Sanitizar entrada: asegurar que todos los modelos están en la lista blanca
  for (const m of parsed.models) {
    if (!REPORTABLE_MODELS[m]) {
      throw new ValidationError(`El modelo "${m}" no está en la lista blanca.`);
    }
  }

  const userPrompt = `Selected models: ${parsed.models.join(', ')}. Suggest authorized relation paths to connect them.`;

  let usedModel = aiEnv.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022';
  let resultText = '';
  let provider: 'anthropic' | 'openai' = 'anthropic';
  const start = Date.now();

  try {
    if (!hasProviderKey('anthropic')) {
      throw new Error('Anthropic API key is missing');
    }
    const client = createProviderClient('anthropic', usedModel);
    const response = await client.complete({
      system: SYSTEM_PROMPT,
      user: userPrompt,
      json: true,
    });
    resultText = response.text;
    const duration = Date.now() - start;
    await prisma.ai_prompt_log.create({
      data: {
        userId: claims.sub,
        officeId: claims.officeIds?.[0] ?? null,
        feature: 'suggest_relations',
        surface: 'web',
        model: usedModel,
        inputTokens: response.usage?.inputTokens ?? 0,
        outputTokens: response.usage?.outputTokens ?? 0,
        durationMs: duration,
        status: 'ok',
      },
    });
  } catch (err) {
    // Fallback to OpenAI
    provider = 'openai';
    usedModel = aiEnv.OPENAI_MODEL || aiEnv.AI_MODEL || 'gpt-4o-mini';
    try {
      if (!hasProviderKey('openai')) {
        throw new Error('OpenAI API key is missing');
      }
      const client = createProviderClient('openai', usedModel);
      const response = await client.complete({
        system: SYSTEM_PROMPT,
        user: userPrompt,
        json: true,
      });
      resultText = response.text;
      const duration = Date.now() - start;
      await prisma.ai_prompt_log.create({
        data: {
          userId: claims.sub,
          officeId: claims.officeIds?.[0] ?? null,
          feature: 'suggest_relations',
          surface: 'web',
          model: usedModel,
          inputTokens: response.usage?.inputTokens ?? 0,
          outputTokens: response.usage?.outputTokens ?? 0,
          durationMs: duration,
          status: 'ok',
        },
      });
    } catch (fallbackErr) {
      const duration = Date.now() - start;
      await prisma.ai_prompt_log.create({
        data: {
          userId: claims.sub,
          officeId: claims.officeIds?.[0] ?? null,
          feature: 'suggest_relations',
          surface: 'web',
          model: 'fallback-failed',
          inputTokens: 0,
          outputTokens: 0,
          durationMs: duration,
          status: 'error',
        },
      });
      throw fallbackErr;
    }
  }

  // Parsear y sanitizar la respuesta de la IA
  let relations: string[][] = [];
  try {
    const cleanText = resultText.replace(/```json/g, '').replace(/```/g, '').trim();
    const parsedResponse = JSON.parse(cleanText);
    if (parsedResponse && Array.isArray(parsedResponse.relations)) {
      relations = parsedResponse.relations;
    }
  } catch (e) {
    // Falla de parseo
  }

  // Sanitización post-IA: solo dejar relaciones explícitamente en la lista blanca de adyacencia
  const sanitizedRelations = relations.filter(([fromModel, toModel]) => {
    if (!fromModel || !toModel) return false;
    const allowed = ALLOWED_RELATIONS_PATHS[fromModel];
    return allowed && allowed[toModel];
  });

  return json({ relations: sanitizedRelations });
});
