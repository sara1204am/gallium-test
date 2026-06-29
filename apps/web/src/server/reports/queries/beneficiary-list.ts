import { prisma } from '@/server/prisma';
import { ForbiddenError } from '@/server/http/errors';
import { resolveReportOfficeScope } from '../office-scope';
import type { QueryFn } from './types';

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

  const { isAdmin, officeIds: userOfficeIds } = await resolveReportOfficeScope(userId);

  if (typeof officeId === 'string' && officeId) {
    if (!isAdmin) {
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
  if (isAdmin) {
    return prisma.beneficiary.findMany({
      where: baseWhere,
      select: SELECT,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  if (userOfficeIds.length === 0) return [];
  return prisma.beneficiary.findMany({
    where: { ...baseWhere, officeId: { in: userOfficeIds } },
    select: SELECT,
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
};
