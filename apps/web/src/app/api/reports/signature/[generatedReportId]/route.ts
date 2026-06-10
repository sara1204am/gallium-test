import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import {
  findSignatureField,
  toSignatureArea,
  type CanvasState,
  type SignatureArea,
} from '@ga10/shared';
import { getReportSettings } from '@/server/reports/settings/get-settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

export const GET = withAuth<{ generatedReportId: string }>(async ({ params, claims }) => {
  const { generatedReportId } = await params;

  const report = await prisma.generatedReport.findUnique({
    where: { id: generatedReportId },
    select: { id: true, requestedBy: true, templateId: true, templateVersionId: true },
  });
  if (!report) throw new NotFoundError(`Report ${generatedReportId}`);

  // claims.roles are UNPREFIXED (`admin`); mirrors download/[jobId]/route.ts.
  const isAdmin = claims.roles.includes('admin');
  if (!isAdmin && report.requestedBy !== claims.sub) {
    throw new ForbiddenError('not_your_report');
  }

  // Native signature view, computed directly from the ReportSignature row (no
  // external service). `area` is the field the inline panel renders the overlay
  // at; status/signed/provider drive the panel + ReportButton gate.
  const area = await resolveArea(report.templateId, report.templateVersionId);

  const signatureRow = await prisma.reportSignature.findUnique({
    where: { generatedReportId },
    select: { provider: true, status: true },
  });
  const status = signatureRow?.status ?? 'none';
  const provider = signatureRow?.provider ?? 'native';
  const signed = status === 'signed';

  // Drives whether the inline panel locks the signer name to the logged-in user
  // ('locked') or lets them edit it ('open').
  const { signerNameMode } = await getReportSettings();

  return json({
    status,
    signed,
    provider,
    area,
    signerNameMode,
  });
}, { csrf: false });
