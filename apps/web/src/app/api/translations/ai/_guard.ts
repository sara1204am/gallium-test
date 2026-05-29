/**
 * Shared 503 response for AI endpoints when ANTHROPIC_API_KEY is unset.
 * UI reads `error.code === 'ai_not_configured'` to render a friendly state.
 */
import { NextResponse } from 'next/server';
import { isAiConfigured } from '@/server/services/translations/ai/anthropic-client';

export function aiNotConfiguredResponse(): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: 'ai_not_configured',
        message: 'ANTHROPIC_API_KEY is not set',
      },
    },
    { status: 503 },
  );
}

export function checkAiConfigured(): NextResponse | null {
  if (!isAiConfigured()) return aiNotConfiguredResponse();
  return null;
}
