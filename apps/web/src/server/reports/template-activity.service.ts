import { prisma } from '@/server/prisma';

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
// with its (optional) signature status — newest first. The signer name is
// resolved from the requesting user. Used by the template Activity dialog.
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

  const reports = await prisma.generatedReport.findMany(query);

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
