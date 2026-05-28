import { prisma } from '@/server/prisma';
import { ForbiddenError } from '@/server/http/errors';
import type { QueryFn } from './index';

async function getUserOfficeIds(userId: string): Promise<string[]> {
  const rows = await prisma.user_office.findMany({
    where: { userId, softDelete: false },
    select: { officeId: true },
  });
  return rows.map((r) => r.officeId).filter(Boolean) as string[];
}

async function isAdminUser(userId: string): Promise<boolean> {
  const mapping = await prisma.role_mapping.findFirst({
    where: {
      userId,
      softDelete: false,
      role: { name: { in: ['admin', 'superadmin'] }, softDelete: false },
    },
  });
  return mapping !== null;
}

const SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  genderCt: true,
  gradeLevel: true,
  status: true,
  officeId: true,
  createdAt: true,
} as const;

export const beneficiaryList: QueryFn = async (params, userId) => {
  const officeId = params['officeId'];
  const status = typeof params['status'] === 'string' ? params['status'] : undefined;
  const baseWhere = { softDelete: false, ...(status ? { status } : {}) };

  const admin = await isAdminUser(userId);

  if (typeof officeId === 'string' && officeId) {
    if (!admin) {
      const userOfficeIds = await getUserOfficeIds(userId);
      if (userOfficeIds.length > 0 && !userOfficeIds.includes(officeId)) {
        throw new ForbiddenError('office_access_denied');
      }
    }
    return prisma.beneficiary.findMany({
      where: { ...baseWhere, officeId },
      select: SELECT,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  // No officeId: admins see all, others restricted to their offices
  if (admin) {
    return prisma.beneficiary.findMany({
      where: baseWhere,
      select: SELECT,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  const userOfficeIds = await getUserOfficeIds(userId);
  if (userOfficeIds.length === 0) return [];
  return prisma.beneficiary.findMany({
    where: { ...baseWhere, officeId: { in: userOfficeIds } },
    select: SELECT,
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
};
