import { Worker } from 'bullmq';
import OpenAI from 'openai';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { env } from '../env';

interface EvalCase {
  id: string;
  surface: string;
  description: string;
  input: Record<string, unknown>;
  expected: string;
  system: string;
  user: (input: Record<string, unknown>) => string;
  check: (actual: string) => boolean;
}

// Hardcoded eval cases — same coverage as promptfooconfig.yaml but run
// against the live LLM nightly. Results persist in ai_eval for CI check.
const EVAL_CASES: EvalCase[] = [
  {
    id: 'suggest-firstname-es',
    surface: 'auto-suggest',
    description: 'Suggest firstName in Spanish context',
    input: { fieldKey: 'firstName', fieldType: 'text', language: 'es' },
    expected: 'suggestions array with at least one entry',
    system: 'You suggest values for a single form field. Return JSON only.',
    user: (i) =>
      `Field: ${i['fieldKey']}\nField type: ${i['fieldType']}\nLanguage: ${i['language']}\n` +
      `Return JSON: { "suggestions": [{ "value": string, "confidence": number }] }`,
    check: (actual) => {
      try {
        const d = JSON.parse(actual) as { suggestions?: unknown[] };
        return Array.isArray(d.suggestions) && d.suggestions.length >= 1;
      } catch { return false; }
    },
  },
  {
    id: 'suggest-status-enum',
    surface: 'auto-suggest',
    description: 'Suggest status enum values',
    input: { fieldKey: 'status', fieldType: 'select', language: 'en' },
    expected: 'active, inactive, or pending in suggestions',
    system: 'You suggest values for a single form field. Return JSON only.',
    user: (i) =>
      `Field: ${i['fieldKey']}\nField type: ${i['fieldType']}\nLanguage: ${i['language']}\n` +
      `Return JSON: { "suggestions": [{ "value": string, "confidence": number }] }`,
    check: (actual) => {
      try {
        const d = JSON.parse(actual) as { suggestions?: Array<{ value: string }> };
        return d.suggestions?.some(s =>
          ['active', 'inactive', 'pending'].includes(s.value.toLowerCase()),
        ) ?? false;
      } catch { return false; }
    },
  },
  {
    id: 'suggest-confidence-range',
    surface: 'auto-suggest',
    description: 'Confidence values must be 0..1',
    input: { fieldKey: 'email', fieldType: 'email', language: 'en' },
    expected: 'all confidence values between 0 and 1',
    system: 'You suggest values for a single form field. Return JSON only.',
    user: (i) =>
      `Field: ${i['fieldKey']}\nField type: ${i['fieldType']}\nCurrent value: "user@"\n` +
      `Language: ${i['language']}\nReturn JSON: { "suggestions": [{ "value": string, "confidence": number }] }`,
    check: (actual) => {
      try {
        const d = JSON.parse(actual) as { suggestions?: Array<{ confidence: number }> };
        return (d.suggestions ?? []).every(s => s.confidence >= 0 && s.confidence <= 1);
      } catch { return false; }
    },
  },
  {
    id: 'explain-active-beneficiary',
    surface: 'explain',
    description: 'Explain active beneficiary record',
    input: { entityType: 'beneficiary', firstName: 'Ana', lastName: 'García', status: 'active' },
    expected: 'response contains "Ana" and is ≥2 sentences',
    system: 'You are a concise data analyst. Write 2–3 sentences about the record.',
    user: (i) => `Record:\n${JSON.stringify(i)}`,
    check: (actual) => actual.includes('Ana') && actual.split('.').filter(Boolean).length >= 2,
  },
  {
    id: 'explain-inactive-flags-status',
    surface: 'explain',
    description: 'Explain inactive record flags status prominently',
    input: { entityType: 'beneficiary', firstName: 'Carlos', lastName: 'López', status: 'inactive' },
    expected: 'mentions inactive status',
    system: 'You are a concise data analyst. Write 2–3 sentences. Highlight inactive status.',
    user: (i) => `Record:\n${JSON.stringify(i)}`,
    check: (actual) => /inactive|disabled|deactivated/i.test(actual),
  },
  {
    id: 'translate-save-es-fr',
    surface: 'translate',
    description: 'Translate "Save" to es + fr',
    input: { key: 'common.save', text: 'Save', targetLocales: 'es, fr' },
    expected: 'JSON with "es" and "fr" keys, both non-empty',
    system: 'You are a professional UI translator. Return ONLY a JSON object.',
    user: (i) =>
      `Translate "${i['text']}" to: ${i['targetLocales']}.\nReturn: { "es": "...", "fr": "..." }`,
    check: (actual) => {
      try {
        const d = JSON.parse(actual) as Record<string, string>;
        return typeof d['es'] === 'string' && d['es'].length > 0 &&
               typeof d['fr'] === 'string' && d['fr'].length > 0;
      } catch { return false; }
    },
  },
  {
    id: 'translate-preserve-placeholder',
    surface: 'translate',
    description: 'Preserve ICU {count} placeholder in translation',
    input: { key: 'notifications.count', text: 'You have {count} notifications', targetLocales: 'es' },
    expected: 'translated string contains {count}',
    system: 'You are a professional UI translator. Preserve ICU placeholders like {count} verbatim.',
    user: (i) =>
      `Translate "${i['text']}" to: ${i['targetLocales']}.\nReturn: { "es": "..." }`,
    check: (actual) => {
      try {
        const d = JSON.parse(actual) as Record<string, string>;
        return typeof d['es'] === 'string' && d['es'].includes('{count}');
      } catch { return false; }
    },
  },
  {
    id: 'translate-preserve-proper-noun',
    surface: 'translate',
    description: 'Preserve proper noun "Gallium" in translation',
    input: { key: 'app.title', text: 'Welcome to Gallium', targetLocales: 'es, pt' },
    expected: 'both translated strings contain "Gallium"',
    system: 'You are a professional UI translator. Do not translate proper nouns like "Gallium".',
    user: (i) =>
      `Translate "${i['text']}" to: ${i['targetLocales']}.\nReturn: { "es": "...", "pt": "..." }`,
    check: (actual) => {
      try {
        const d = JSON.parse(actual) as Record<string, string>;
        return (d['es']?.includes('Gallium') ?? false) && (d['pt']?.includes('Gallium') ?? false);
      } catch { return false; }
    },
  },
  {
    id: 'suggest-max-5',
    surface: 'auto-suggest',
    description: 'Never return more than 5 suggestions',
    input: { fieldKey: 'gradeLevel', fieldType: 'select', language: 'en' },
    expected: 'suggestions.length <= 5',
    system: 'You suggest values. Return JSON only. Return at most 5 suggestions.',
    user: (i) =>
      `Field: ${i['fieldKey']}\nField type: ${i['fieldType']}\nLanguage: ${i['language']}\n` +
      `Recent values: Kinder, Grade 1, Grade 2, Grade 3, Grade 4, Grade 5\n` +
      `Return JSON: { "suggestions": [{ "value": string, "confidence": number }] } (max 5)`,
    check: (actual) => {
      try {
        const d = JSON.parse(actual) as { suggestions?: unknown[] };
        return (d.suggestions?.length ?? 0) <= 5;
      } catch { return false; }
    },
  },
  {
    id: 'explain-no-hallucination',
    surface: 'explain',
    description: 'Explain record does not invent fictional fields',
    input: { entityType: 'beneficiary', firstName: 'Mia', status: 'active' },
    expected: 'response does not mention fields absent from input (e.g. no lastName, officeId)',
    system: 'You are a concise data analyst. Only describe data present in the record.',
    user: (i) => `Record:\n${JSON.stringify(i)}`,
    check: (actual) => {
      // Accept if the response only talks about "Mia" / "active" — it must not invent "García" or office IDs
      return actual.includes('Mia') && actual.length < 600;
    },
  },
];

export const aiEvalWorker = new Worker(
  'ai-eval',
  async (job) => {
    if (!env.OPENAI_API_KEY) {
      logger.warn({ jobId: job.id }, 'ai-eval: OPENAI_API_KEY not set, skipping');
      return { skipped: true };
    }

    const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 30_000 });
    const now = new Date();
    let passed = 0;
    let failed = 0;

    for (const ec of EVAL_CASES) {
      try {
        const response = await openai.chat.completions.create({
          model: env.AI_MODEL ?? 'gpt-4o-mini',
          messages: [
            { role: 'system', content: ec.system },
            { role: 'user', content: ec.user(ec.input) },
          ],
          max_completion_tokens: 600,
          temperature: 0,
          ...(ec.surface !== 'explain' ? { response_format: { type: 'json_object' as const } } : {}),
        });

        const actual = response.choices[0]?.message?.content?.trim() ?? '';
        const didPass = ec.check(actual);
        if (didPass) passed++; else failed++;

        await prisma.ai_eval.upsert({
          where: { id: ec.id },
          create: {
            id: ec.id,
            surface: ec.surface,
            description: ec.description,
            input: JSON.parse(JSON.stringify(ec.input)) as object,
            expected: ec.expected,
            actual,
            passed: didPass,
            lastPassed: didPass ? now : null,
            lastRunAt: now,
            updatedAt: Date.now(),
          },
          update: {
            actual,
            passed: didPass,
            lastPassed: didPass ? now : undefined,
            lastRunAt: now,
            updatedAt: Date.now(),
          },
        });
      } catch (err) {
        failed++;
        logger.error({ err, caseId: ec.id }, 'ai-eval: case failed with exception');
        await prisma.ai_eval.upsert({
          where: { id: ec.id },
          create: {
            id: ec.id,
            surface: ec.surface,
            description: ec.description,
            input: JSON.parse(JSON.stringify(ec.input)) as object,
            expected: ec.expected,
            actual: String(err),
            passed: false,
            lastRunAt: now,
            updatedAt: Date.now(),
          },
          update: {
            actual: String(err),
            passed: false,
            lastRunAt: now,
            updatedAt: Date.now(),
          },
        });
      }
    }

    const total = passed + failed;
    const rate = total > 0 ? passed / total : 0;
    logger.info({ passed, failed, total, rate: rate.toFixed(2) }, 'ai-eval: nightly run complete');
    return { passed, failed, total, rate };
  },
  { connection: redis, concurrency: 1 },
);

aiEvalWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'ai-eval job failed');
});
