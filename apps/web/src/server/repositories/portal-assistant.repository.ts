// Portal assistant repository — CRUD for portal_assistant_log.
// beneficiaryId is ALWAYS caller-provided from JWT claims; never from client input.
import type { PrismaClient } from '@prisma/client';

export interface AssistantLogRow {
  id: string;
  beneficiaryId: string;
  prompt: string;
  response: string | null;
  intent: string | null;
  feedback: string | null;
  createdAt: Date;
}

/** Create a new log entry. prompt/response are token-count logged only — see service. */
export async function createAssistantLog(
  prisma: PrismaClient,
  data: {
    beneficiaryId: string;
    prompt: string;
    response: string;
    intent?: string;
  },
): Promise<AssistantLogRow> {
  return prisma.portal_assistant_log.create({
    data: {
      beneficiaryId: data.beneficiaryId,
      prompt: data.prompt,
      response: data.response,
      intent: data.intent ?? null,
    },
    select: {
      id: true,
      beneficiaryId: true,
      prompt: true,
      response: true,
      intent: true,
      feedback: true,
      createdAt: true,
    },
  });
}

/** Update the feedback field. Verifies beneficiaryId to prevent cross-tenant write. */
export async function updateAssistantLogFeedback(
  prisma: PrismaClient,
  logId: string,
  beneficiaryId: string,
  feedback: 'up' | 'down',
): Promise<boolean> {
  const result = await prisma.portal_assistant_log.updateMany({
    where: { id: logId, beneficiaryId },
    data: { feedback },
  });
  return result.count > 0;
}
