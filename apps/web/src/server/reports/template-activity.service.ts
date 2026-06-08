import { prisma } from '@/server/prisma';
import { reconcileSignature } from '@/server/reports/docuseal/service';

export interface TemplateActivityRow {
  generatedReportId: string;
  createdAt: string;
  status: string;
  output: string;
  signerName: string;
  signatureStatus: string | null;
  signedAt: string | null;
  hasSignedFile: boolean;
}

const DEFAULT_LIMIT = 50;

// Returns the recent generation activity for a template — each generated report
// with its (optional) DocuSeal signature status — newest first. The signer name
// is resolved from the requesting user. Used by the template Activity dialog.
export async function getTemplateActivity(
  templateId: string,
  limit = DEFAULT_LIMIT,
): Promise<TemplateActivityRow[]> {
  const select = {
    id: true,
    createdAt: true,
    status: true,
    output: true,
    requestedBy: true,
    signature: { select: { status: true, completedAt: true, signedFilePath: true } },
  } as const;
  const query = { where: { templateId }, orderBy: { createdAt: 'desc' as const }, take: limit, select };

  let reports = await prisma.generatedReport.findMany(query);

  // Pull DocuSeal state for any signatures still pending so the log reflects the
  // real signed state even when webhooks never reached this app (e.g. local dev).
  // Best-effort + bounded to this page; re-read once after reconciling.
  const pendingIds = reports.filter((r) => r.signature?.status === 'pending').map((r) => r.id);
  if (pendingIds.length > 0) {
    await Promise.allSettled(pendingIds.map((id) => reconcileSignature(id)));
    reports = await prisma.generatedReport.findMany(query);
  }

  const userIds = [...new Set(reports.map((r) => r.requestedBy))];
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, firstName: true, lastName: true, email: true },
  });
  const nameById = new Map(
    users.map((u) => [u.id, [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email || u.id]),
  );

  return reports.map((r) => ({
    generatedReportId: r.id,
    createdAt: r.createdAt.toISOString(),
    status: r.status,
    output: r.output,
    signerName: nameById.get(r.requestedBy) ?? r.requestedBy,
    signatureStatus: r.signature?.status ?? null,
    signedAt: r.signature?.completedAt?.toISOString() ?? null,
    hasSignedFile: Boolean(r.signature?.signedFilePath),
  }));
}
