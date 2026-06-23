import type { Prisma, PrismaClient, center_enrollment } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;
const nowEpoch = () => Math.floor(Date.now() / 1000);

export interface CenterInfo {
  id: string;
  code: string;
  name: string;
  nameTranslations: Prisma.JsonValue;
  icon: string | null;
  color: string | null;
}

export interface ServiceInfo {
  id: string;
  code: string;
  name: string;
  nameTranslations: Prisma.JsonValue;
  icon: string | null;
  color: string | null;
}

export type EnrollmentRow = center_enrollment & {
  center: CenterInfo;
  services: ServiceInfo[];
};

const CENTER_SELECT = {
  id: true,
  code: true,
  name: true,
  nameTranslations: true,
  icon: true,
  color: true,
  services: {
    where: { softDelete: false, status: true },
    orderBy: { sortOrder: 'asc' as const },
    select: {
      service: {
        select: {
          id: true,
          code: true,
          name: true,
          nameTranslations: true,
          icon: true,
          color: true,
        },
      },
    },
  },
} satisfies Prisma.centerSelect;

type RawEnrollmentWithCenter = center_enrollment & {
  center: {
    id: string;
    code: string;
    name: string;
    nameTranslations: Prisma.JsonValue;
    icon: string | null;
    color: string | null;
    services: { service: ServiceInfo }[];
  };
};

function mapRow(raw: RawEnrollmentWithCenter): EnrollmentRow {
  const { center, ...rest } = raw;
  return {
    ...rest,
    center: {
      id: center.id,
      code: center.code,
      name: center.name,
      nameTranslations: center.nameTranslations,
      icon: center.icon,
      color: center.color,
    },
    services: center.services.map((cs) => cs.service),
  };
}

export async function findById(tx: Tx, id: string): Promise<EnrollmentRow | null> {
  const raw = await tx.center_enrollment.findFirst({
    where: { id, softDelete: false },
    include: { center: { select: CENTER_SELECT } },
  });
  if (!raw) return null;
  return mapRow(raw as RawEnrollmentWithCenter);
}

export function findOpen(tx: Tx, beneficiaryId: string, centerId: string): Promise<center_enrollment | null> {
  return tx.center_enrollment.findFirst({
    where: { beneficiaryId, centerId, status: 'open', softDelete: false },
  });
}

export async function listByBeneficiary(tx: Tx, beneficiaryId: string): Promise<EnrollmentRow[]> {
  // Open first, then most-recent.
  const raws = await tx.center_enrollment.findMany({
    where: { beneficiaryId, softDelete: false },
    orderBy: [{ status: 'asc' }, { enrolledAt: 'desc' }],
    include: { center: { select: CENTER_SELECT } },
  });
  return (raws as RawEnrollmentWithCenter[]).map(mapRow);
}

export function countActive(tx: Tx, beneficiaryId: string): Promise<number> {
  return tx.center_enrollment.count({ where: { beneficiaryId, status: 'open', softDelete: false } });
}

export function create(tx: Tx, data: Prisma.center_enrollmentUncheckedCreateInput): Promise<center_enrollment> {
  return tx.center_enrollment.create({ data: { ...data, updatedAt: nowEpoch() } });
}

export function update(tx: Tx, id: string, data: Prisma.center_enrollmentUncheckedUpdateInput): Promise<center_enrollment> {
  return tx.center_enrollment.update({ where: { id }, data: { ...data, updatedAt: nowEpoch() } });
}
