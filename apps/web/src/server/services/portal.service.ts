// Read-only views exposed to authenticated portal sessions. Every query is
// constrained by the JWT's `beneficiaryId` claim — a portal session can
// never see another beneficiary's data even if the request shape allows it.
import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import type { PortalAccessClaims } from '../auth/portal-jwt';

export interface PortalBeneficiaryDto {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  birthDate: string | null;
  status: string | null;
}

export async function getOwnBeneficiary(
  ctx: RequestContext,
  claims: PortalAccessClaims,
): Promise<PortalBeneficiaryDto> {
  const b = await ctx.prisma.beneficiary.findFirst({
    where: { id: claims.beneficiaryId, softDelete: false },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      birthDate: true,
      status: true,
    },
  });
  if (!b) throw new NotFoundError('beneficiary_missing');
  return {
    id: b.id,
    firstName: b.firstName,
    lastName: b.lastName,
    email: b.email,
    birthDate: b.birthDate?.toISOString() ?? null,
    status: b.status,
  };
}

export interface PortalDmsItem {
  id: string;
  name: string;
  fileName: string;
  fileMime: string | null;
  fileSize: string | null;
  createdAt: string;
}

export async function listOwnDms(
  ctx: RequestContext,
  claims: PortalAccessClaims,
): Promise<PortalDmsItem[]> {
  const rows = await ctx.prisma.dms.findMany({
    where: {
      softDelete: false,
      scanStatus: { not: 'PENDING' },
      model: 'beneficiary',
      modelId: claims.beneficiaryId,
    },
    select: {
      id: true,
      name: true,
      fileName: true,
      fileMime: true,
      fileSize: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    fileName: r.fileName,
    fileMime: r.fileMime,
    fileSize: r.fileSize?.toString() ?? null,
    createdAt: r.createdAt?.toISOString() ?? new Date(0).toISOString(),
  }));
}

export async function findOwnDmsById(
  ctx: RequestContext,
  claims: PortalAccessClaims,
  dmsId: string,
) {
  const row = await ctx.prisma.dms.findFirst({
    where: {
      id: dmsId,
      softDelete: false,
      scanStatus: { not: 'PENDING' },
      model: 'beneficiary',
      modelId: claims.beneficiaryId,
    },
    select: {
      id: true,
      filePath: true,
      fileName: true,
      fileMime: true,
      fileSize: true,
    },
  });
  if (!row) throw new NotFoundError('dms_not_found');
  return row;
}
