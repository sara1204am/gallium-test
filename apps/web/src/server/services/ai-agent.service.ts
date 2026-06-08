import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { semanticCacheLookup } from '../ai/semantic-cache';
import { agentQueue } from '../queues/agent.queue';
import type { AgentChatInput } from '../http/schemas/ai-agent';

export interface AgentChatResponse {
  jobId: string;
  cached: false;
}

export interface AgentCachedResponse {
  cached: true;
  result: string;
}

export type AgentResponse = AgentChatResponse | AgentCachedResponse;

export async function startAgentChat(
  ctx: RequestContext,
  roles: string[],
  input: AgentChatInput,
): Promise<AgentResponse> {
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  const cached = await semanticCacheLookup(input.message);
  if (cached) {
    ctx.logger.info({ feature: 'ai-agent', cacheHit: true }, 'ai.agent: semantic cache hit');
    return { cached: true, result: cached };
  }

  const job = await agentQueue.add('agent-chat', {
    prompt: input.message,
    userId: ctx.user!.id,
    roles,
    context: { history: input.history ?? [], conversationId: input.conversationId },
  });

  ctx.logger.info({ feature: 'ai-agent', jobId: job.id }, 'ai.agent: job enqueued');

  return { jobId: job.id!, cached: false };
}
