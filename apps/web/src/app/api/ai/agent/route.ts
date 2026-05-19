import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { isCapabilityEnabled } from '@/server/ai/capabilities';
import { agentChatSchema } from '@/server/http/schemas/ai-agent';
import { startAgentChat } from '@/server/services/ai-agent.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Capability probe — returns 403 when ai.agent is disabled.
export const GET = withAuth(async ({ ctx }) => {
  if (!(await isCapabilityEnabled(ctx, 'ai.agent'))) {
    throw new ForbiddenError('AI feature disabled');
  }

  return json({ status: 'ok' });
}, { csrf: false });

// Chat endpoint — returns cached result or enqueues a BullMQ agent job.
export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await isCapabilityEnabled(ctx, 'ai.agent'))) {
    throw new ForbiddenError('AI feature disabled');
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = agentChatSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.flatten());
  }

  const result = await startAgentChat(ctx, claims.roles, parsed.data);
  return json(result);
});
