// Portal assistant feedback — POST /api/portal/assistant/feedback
// Stores 👍/👎 on a portal_assistant_log row owned by the beneficiary.
import { NextResponse } from 'next/server';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { assistantFeedbackSchema } from '@ga10/shared/schemas/portal';
import { submitFeedback } from '@/server/services/portal-assistant.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withPortalAuth(async ({ req, claims }) => {
  const body = assistantFeedbackSchema.parse(await req.json());

  await submitFeedback(body.logId, claims.beneficiaryId, body.feedback);

  return new NextResponse(null, { status: 204 });
});
