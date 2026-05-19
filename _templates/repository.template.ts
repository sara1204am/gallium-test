// Template: Repository (Prisma access)
// Save to: apps/web/src/server/repositories/{{name}}.repository.ts

import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

export function findMany(tx: Tx, params: { skip: number; take: number; search?: string }) {
  return tx.{{model}}.findMany({
    where: {
      softDelete: false,
      ...(params.search ? { /* TODO: search filter */ } : {}),
    },
    skip: params.skip,
    take: params.take,
    orderBy: { createdAt: 'desc' },
  });
}

export function count(tx: Tx, params: { search?: string }) {
  return tx.{{model}}.count({
    where: {
      softDelete: false,
      ...(params.search ? { /* TODO: search filter */ } : {}),
    },
  });
}

export function findById(tx: Tx, id: string) {
  return tx.{{model}}.findFirst({ where: { id, softDelete: false } });
}

export function create(tx: Tx, data: Prisma.{{Name}}CreateInput) {
  return tx.{{model}}.create({ data });
}

export function update(tx: Tx, id: string, data: Prisma.{{Name}}UpdateInput) {
  return tx.{{model}}.update({ where: { id }, data });
}

export function softDelete(tx: Tx, id: string) {
  return tx.{{model}}.update({ where: { id }, data: { softDelete: true } });
}
