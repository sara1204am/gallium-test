// Worker job — auto-route every standalone-form submission.
// Calls P39 to pick a target role + urgency, fans out alert rows + WS events.
// `alert` requires a creator userId; we use the standalone's creator.

import { Worker } from 'bullmq';
import { bullmqConnection } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { hub } from '../ws/hub';
import { complete as llmComplete } from '../ai/llm';
import { z } from 'zod';

// Job payload — duplicated here so the worker has no apps/web path-alias
// dependency. Keep in sync with apps/web/src/server/queues/standalone-alert.queue.ts.
interface StandaloneAlertJobData {
  responseId: string;
  formStandaloneId: string;
  values: Record<string, unknown>;
}

// We duplicate the prompt + schema locally so the worker has no `apps/web`
// dependency at runtime (the path-aliased import would only resolve at
// type-check time anyway).
const SYSTEM_PROMPT = `
You decide who should be alerted when a standalone form is submitted.
You return JSON only — no chat, no preamble.

Inputs include the form fields and the submitted values. PII has already
been stripped by the caller.

Pick a routing target:
  - role: one of the staff role names provided as a hint, OR the configured
          fallback role.
  - urgency: 'low' | 'normal' | 'high'. High only when content suggests
             distress, urgency, or safety risk.
  - summary: ≤120 chars, third-person, factual.
`.trim();

const responseSchema = z.object({
  role: z.string().min(1).max(100),
  urgency: z.enum(['low', 'normal', 'high']),
  summary: z.string().min(1).max(200),
});

interface FieldShape { name: string; type: string; label?: string }

function buildUserPrompt(args: {
  formName: string;
  fields: FieldShape[];
  values: Record<string, unknown>;
  fallbackRole: string;
  availableRoles: string[];
}): string {
  const fields = args.fields
    .map((f) => `  - ${f.name} (${f.type})${f.label ? `: "${f.label}"` : ''}`)
    .join('\n');
  return `
Form: ${args.formName}
Fields:
${fields}

Submitted values: ${JSON.stringify(args.values)}
Fallback role: ${args.fallbackRole}
Available roles: ${args.availableRoles.join(', ') || '(none)'}

Return JSON: { "role": string, "urgency": "low"|"normal"|"high", "summary": string }
`.trim();
}

function tryExtractJson(text: string): unknown | null {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fence?.[1] ?? trimmed).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

export const standaloneAlertWorker = new Worker<StandaloneAlertJobData>(
  'standalone-alert',
  async (job) => {
    const { responseId, formStandaloneId, values } = job.data;

    const standalone = await prisma.form_standalone.findUnique({
      where: { id: formStandaloneId },
      include: { formDefinition: { select: { name: true, fields: true } } },
    });
    if (!standalone) {
      logger.warn({ formStandaloneId }, 'standalone-alert: standalone not found');
      return;
    }

    const fields: FieldShape[] = Array.isArray(standalone.formDefinition.fields)
      ? (standalone.formDefinition.fields as unknown as FieldShape[])
      : [];

    const roleRows = await prisma.role.findMany({
      select: { name: true },
      where: { softDelete: false },
      take: 50,
    });
    const availableRoles = roleRows.map((r) => r.name);

    let chosenRole = standalone.alertTargetRole ?? availableRoles[0] ?? 'admin';
    let urgency: 'low' | 'normal' | 'high' = 'normal';
    let summary = `New ${standalone.name} submission`;

    try {
      const text = await llmComplete({
        system: SYSTEM_PROMPT,
        user: buildUserPrompt({
          formName: standalone.name,
          fields,
          values,
          fallbackRole: standalone.alertTargetRole ?? 'admin',
          availableRoles,
        }),
        json: true,
        maxTokens: 200,
      });
      const parsed = responseSchema.safeParse(tryExtractJson(text));
      if (parsed.success) {
        chosenRole = parsed.data.role;
        urgency = parsed.data.urgency;
        summary = parsed.data.summary;
      }
    } catch (err) {
      logger.warn({ err, responseId }, 'standalone-alert: routing LLM failed; using fallback');
    }

    const role = await prisma.role.findFirst({
      where: { name: chosenRole, softDelete: false },
      select: { id: true },
    });
    if (!role) {
      logger.warn({ chosenRole, responseId }, 'standalone-alert: chosen role not found');
      return;
    }

    const recipients = await prisma.role_mapping.findMany({
      where: { roleId: role.id, softDelete: false, status: true },
      select: { userId: true },
    });
    if (recipients.length === 0) {
      logger.info({ chosenRole, responseId }, 'standalone-alert: role has no users');
      return;
    }

    const priority = urgency === 'high' ? 3 : urgency === 'low' ? 1 : 2;

    const alert = await prisma.alert.create({
      data: {
        userId:   standalone.createdBy,
        title:    `${standalone.name}: ${urgency}`,
        content:  summary,
        priority,
        type:     1,
        sent:     false,
        // Declare the role as the recipient target.
        recipients: {
          create: [{ recipientType: 'role', recipientId: role.id }],
        },
      },
      select: { id: true },
    });

    await prisma.alert_user.createMany({
      data: recipients
        .filter((r): r is { userId: string } => !!r.userId)
        .map((r) => ({ alertId: alert.id, userId: r.userId })),
      skipDuplicates: true,
    });

    for (const r of recipients) {
      if (!r.userId) continue;
      hub.emit(`user:${r.userId}`, 'alert:new', {
        alertId: alert.id,
        title: `${standalone.name}: ${urgency}`,
        content: summary,
        priority,
      });
    }

    logger.info(
      { feature: 'standalone-alert', responseId, role: chosenRole, recipients: recipients.length, urgency },
      'standalone-alert: dispatched',
    );
  },
  {
    connection: bullmqConnection.connection,
    concurrency: 3,
  },
);
