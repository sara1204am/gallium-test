/**
 * Shared 503 response for AI endpoints when the AI key (AI_KEY) is unset.
 * UI reads `error.code === 'ai_not_configured'` to render a friendly state.
 */
import { NextResponse } from 'next/server';
import { isAiConfigured } from '@/server/services/translations/ai/ai-client';

export function aiNotConfiguredResponse(): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: 'ai_not_configured',
        message: 'AI_KEY is not set',
      },
    },
    { status: 503 },
  );
}

export function checkAiConfigured(): NextResponse | null {
  if (!isAiConfigured()) return aiNotConfiguredResponse();
  return null;
}
