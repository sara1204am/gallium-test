import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { llm } from '@/server/ai/client';
import { systemPrompt, userPrompt, outputSchema } from '@/server/ai/prompts/wizard-layout-generate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, claims }) => {
  // Rate limit: 3 calls per minute
  await consumeRateLimit(redis, { name: 'reports:wizard:ai-generate-layout', points: 3, duration: 60 }, claims.sub);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return error(400, 'invalid_json_body');
  }

  // Expect: { name: string, description?: string, rowMode: 'single' | 'multiple', columns: Array<{ key, label, type }> }
  const parsedBody = body as {
    name?: string;
    description?: string;
    rowMode?: 'single' | 'multiple';
    columns?: Array<{ key: string; label: string; type: string }>;
  };

  if (!parsedBody.name || !parsedBody.rowMode || !parsedBody.columns) {
    return error(400, 'missing_required_fields', { fields: ['name', 'rowMode', 'columns'] });
  }

  try {
    const user = userPrompt({
      name: parsedBody.name,
      description: parsedBody.description,
      rowMode: parsedBody.rowMode,
      columns: parsedBody.columns,
    });

    const completion = await llm().complete({
      system: systemPrompt,
      user,
      json: true,
      maxTokens: 3000,
    });

    const raw = completion.text.trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '');

    const parsedJson = JSON.parse(raw);
    const validated = outputSchema.parse(parsedJson);

    // Replace AI-generated page IDs (often non-unique strings like "page_1") with
    // proper UUIDs so React list keys are stable and unique across re-renders.
    const idMap = new Map<string, string>();
    const normalizedPages = validated.pages.map((page) => {
      const newId = crypto.randomUUID();
      idMap.set(page.id, newId);
      return { ...page, id: newId };
    });
    const selectedPageId =
      validated.selectedPageId != null
        ? (idMap.get(validated.selectedPageId) ?? normalizedPages[0]?.id ?? null)
        : null;

    return json({ ...validated, pages: normalizedPages, selectedPageId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI layout generation failed';
    return error(500, 'ai_layout_generation_failed', msg);
  }
}, { csrf: false, roles: [] });
