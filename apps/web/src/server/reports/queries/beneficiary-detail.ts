import { prisma } from '@/server/prisma';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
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

export const beneficiaryDetail: QueryFn = async (params, userId) => {
  const id = params['id'];
  if (typeof id !== 'string' || !id) throw new Error('param id is required');

  const beneficiary = await prisma.beneficiary.findUnique({
    where: { id },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      genderCt: true,
      gradeLevel: true,
      cityCt: true,
      teacherCt: true,
      birthDate: true,
      status: true,
      officeId: true,
      createdAt: true,
      office: { select: { id: true, name: true } },
    },
  });

  if (!beneficiary) throw new NotFoundError('beneficiary_not_found');

  if (beneficiary.officeId) {
    const admin = await isAdminUser(userId);
    if (!admin) {
      const userOfficeIds = await getUserOfficeIds(userId);
      if (userOfficeIds.length > 0 && !userOfficeIds.includes(beneficiary.officeId)) {
        throw new ForbiddenError('office_access_denied');
      }
    }
  }

  return [beneficiary];
};
