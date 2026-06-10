// Portal assistant chat — POST /api/portal/assistant/chat
// Read-only: asks questions about the beneficiary's own data via Claude.
// Rate-limited: 30 requests/hour per beneficiaryId.
import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { checkPortalAssistantRate } from '@/server/auth/rate-limit';
import { assistantChatSchema } from '@ga10/shared/schemas/portal';
import { chat } from '@/server/services/portal-assistant.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withPortalAuth(async ({ req, claims }) => {
  await checkPortalAssistantRate(claims.beneficiaryId);

  const body = assistantChatSchema.parse(await req.json());

  const result = await chat(
    claims.beneficiaryId,
    body.message,
    body.history ?? [],
  );

  return json(result);
});
