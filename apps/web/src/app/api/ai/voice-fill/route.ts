import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { processVoiceFill } from '@/server/services/ai-voice-fill.service';
import { checkAiBudget } from '@/server/services/ai-budget.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// 10 MB limit — MediaRecorder 10s audio is well under this
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

const fieldsSchema = z.array(
  z.object({
    key: z.string().min(1).max(100),
    label: z.string().min(1).max(150),
    type: z.string().min(1).max(50),
  }),
).min(1).max(50);

export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await isCapabilityEnabled(ctx, 'ai.voice-fill'))) {
    return NextResponse.json({ error: { code: 'ai_feature_disabled' } }, { status: 403 });
  }

  await checkAiUserRate(claims.sub);
  await checkAiBudget(ctx);

  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    throw new ValidationError('expected_multipart');
  }

  const form = await req.formData().catch(() => { throw new ValidationError('invalid_form'); });

  const audioEntry = form.get('audio');
  if (!audioEntry || !(audioEntry instanceof Blob)) {
    throw new ValidationError('missing_audio');
  }
  if (audioEntry.size > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: { code: 'audio_too_large' } }, { status: 413 });
  }

  const fieldsRaw = form.get('fields');
  if (!fieldsRaw || typeof fieldsRaw !== 'string') {
    throw new ValidationError('missing_fields');
  }
  let parsedFields: unknown;
  try {
    parsedFields = JSON.parse(fieldsRaw);
  } catch {
    throw new ValidationError('invalid_fields_json');
  }
  const fields = fieldsSchema.parse(parsedFields);

  const language = form.get('language');
  const fileName = (audioEntry as File).name || 'audio.webm';
  const audioBuffer = Buffer.from(await audioEntry.arrayBuffer());

  const result = await processVoiceFill(ctx, claims.roles, {
    audioBuffer,
    fileName,
    fields,
    language: typeof language === 'string' ? language : undefined,
  });

  return json(result);
});
