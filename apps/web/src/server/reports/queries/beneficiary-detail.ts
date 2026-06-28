import { prisma } from '@/server/prisma';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
import { resolveReportOfficeScope } from '../office-scope';
import type { QueryFn } from './types';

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
    const { isAdmin, officeIds: userOfficeIds } = await resolveReportOfficeScope(userId);
    if (!isAdmin) {
      if (userOfficeIds.length > 0 && !userOfficeIds.includes(beneficiary.officeId)) {
        throw new ForbiddenError('office_access_denied');
      }
    }
  }

  return [beneficiary];
};
