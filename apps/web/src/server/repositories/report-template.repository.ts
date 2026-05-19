import type { InputJsonValue } from '@prisma/client/runtime/library';
import type { PrismaClient } from '@prisma/client';

export async function findAll(prisma: PrismaClient, activeOnly = true) {
  return prisma.report_template.findMany({
    where: activeOnly ? { active: true } : undefined,
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      description: true,
      queryKey: true,
      parameters: true,
      active: true,
      createdAt: true,
    },
  });
}

export async function findById(prisma: PrismaClient, id: string) {
  return prisma.report_template.findFirst({ where: { id } });
}

export async function create(
  prisma: PrismaClient,
  data: {
    name: string;
    description?: string;
    queryKey: string;
    parameters: InputJsonValue[];
    template: string;
    createdBy: string;
  },
) {
  return prisma.report_template.create({
    data: {
      name: data.name,
      description: data.description ?? null,
      queryKey: data.queryKey,
      parameters: data.parameters,
      template: data.template,
      createdBy: data.createdBy,
      updatedAt: Date.now(),
    },
  });
}
