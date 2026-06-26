import { prisma } from '@/server/prisma';
import { NotFoundError, ForbiddenError } from '@/server/http/errors';
import {
  findSignatureField,
  toSignatureArea,
  ROLES,
  type CanvasState,
  type SignatureArea,
} from '@ga10/shared';
import { getReportSettings } from '@/server/reports/settings/get-settings';
import { storage, streamToBuffer } from '@/server/storage/storage';
import type { ReportAuth } from '@/server/services/report-acl.service';

// Service layer for GeneratedReport reads that serve bytes or signature state:
// authenticated download, public (hash-token) download and the native-signature
// view. No BullMQ queue dependency, so the public download route stays light.

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export type ReportDownload =
  | { ready: false; status: string }
  | { ready: true; body: Buffer; contentType: string; filename: string };

/** claims.roles are UNPREFIXED (`admin`/`super_admin`). The top role super_admin
 *  also gets the owner-override so it isn't under-permissioned (super_admin theme). */
function isOwnerOrAdmin(requestedBy: string, auth: ReportAuth): boolean {
  return auth.roles.includes(ROLES.ADMIN) || auth.roles.includes(ROLES.SUPER_ADMIN) || requestedBy === auth.userId;
}

/**
 * Load a generated report's bytes for the requester (or an admin). Accepts the
 * BullMQ jobId (backend engine) or the generatedReport UUID (frontend engine).
 * Returns `{ ready:false }` while still generating; throws NotFound/Forbidden.
 */
export async function getReportDownload(jobId: string, auth: ReportAuth): Promise<ReportDownload> {
  const report = await prisma.generatedReport.findFirst({
    where: { OR: [{ id: jobId }, { jobId }] },
    select: { id: true, status: true, filePath: true, requestedBy: true, output: true },
  });
  if (!report) throw new NotFoundError(`Report ${jobId}`);

  // Only the requester (or admins) can download.
  if (!isOwnerOrAdmin(report.requestedBy, auth)) {
    throw new ForbiddenError('not_your_report');
  }

  if (report.status !== 'done') return { ready: false, status: report.status };
  if (!report.filePath) throw new NotFoundError(`File for job ${jobId}`);

  const ext = report.output === 'docx' ? 'docx' : 'pdf';
  const body = await streamToBuffer(await storage.get(report.filePath));
  return {
    ready: true,
    body,
    contentType: MIME[report.output ?? 'pdf'] ?? 'application/octet-stream',
    filename: `report-${report.id}.${ext}`,
  };
}

/**
 * Public, token-based download: the token is the report's SHA-256 hash (unique,
 * unguessable). Returns `null` when no matching, completed, stored report exists.
 */
export async function getPublicReportDownload(
  token: string,
): Promise<{ body: Buffer; contentType: string; filename: string } | null> {
  // SHA-256 hex is 64 chars; reject anything that obviously isn't a token.
  if (!token || token.length < 16) return null;

  const report = await prisma.generatedReport.findFirst({
    where: { hash: token, status: 'done' },
    select: { id: true, filePath: true, output: true },
  });
  if (!report?.filePath) return null;

  const ext = report.output === 'docx' ? 'docx' : 'pdf';
  const body = await streamToBuffer(await storage.get(report.filePath));
  return {
    body,
    contentType: MIME[report.output ?? 'pdf'] ?? 'application/octet-stream',
    filename: `report-${report.id}.${ext}`,
  };
}

// Resolve the signature field area from the canvas that produced this report.
// Precedence mirrors the worker: the exact published-version snapshot used for
// generation (templateVersionId) → the template's live draft canvas. Returns
// null when no resolvable top-level signature field exists.
async function resolveArea(
  templateId: string,
  templateVersionId: string | null,
): Promise<SignatureArea | null> {
  let canvas: unknown;
  if (templateVersionId) {
    const version = await prisma.reportTemplateVersion.findUnique({
      where: { id: templateVersionId },
      select: { canvasJson: true },
    });
    canvas = version?.canvasJson;
  }
  if (!canvas) {
    const template = await prisma.reportTemplate.findUnique({
      where: { id: templateId },
      select: { canvasJson: true },
    });
    canvas = template?.canvasJson;
  }
  if (!canvas) return null;

  const placement = findSignatureField(canvas as CanvasState);
  return placement ? toSignatureArea(placement) : null;
}

/**
 * Native-signature view for the inline sign panel / ReportButton gate. Computed
 * directly from the ReportSignature row (no external service). Owner-or-admin
 * only. Throws NotFound/Forbidden.
 */
export async function getSignatureView(generatedReportId: string, auth: ReportAuth) {
  const report = await prisma.generatedReport.findUnique({
    where: { id: generatedReportId },
    select: { id: true, requestedBy: true, templateId: true, templateVersionId: true },
  });
  if (!report) throw new NotFoundError(`Report ${generatedReportId}`);

  if (!isOwnerOrAdmin(report.requestedBy, auth)) {
    throw new ForbiddenError('not_your_report');
  }

  const area = await resolveArea(report.templateId, report.templateVersionId);

  const signatureRow = await prisma.reportSignature.findUnique({
    where: { generatedReportId },
    select: { provider: true, status: true },
  });
  const status = signatureRow?.status ?? 'none';
  const provider = signatureRow?.provider ?? 'native';
  const signed = status === 'signed';

  // Drives whether the inline panel locks the signer name to the logged-in user.
  const { signerNameMode } = await getReportSettings();

  return { status, signed, provider, area, signerNameMode };
}
