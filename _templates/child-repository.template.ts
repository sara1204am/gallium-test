// Template: Repository for a 1-N CHILD entity of a composite module.
// Save to: apps/web/src/server/repositories/{{parent}}-{{child}}.repository.ts
// Modeled on apps/web/src/server/repositories/beneficiary-note.repository.ts.
//
// Placeholders:
//   {{Child}}        PascalCase singular   e.g. FamilyMember
//   {{child}}        camelCase singular     e.g. familyMember
//   {{child_model}}  Prisma model id        e.g. student_family_member
//   {{parentId}}     camelCase FK field     e.g. studentId
//   {{CHILD_SELECT}}      generated `field: true,` lines
//   {{CHILD_ROW_FIELDS}}  generated `field: T;` row type lines
//   {{CHILD_CREATE_ARGS}} generated `field: T;` create-arg lines
//   {{CHILD_UPDATE_ARGS}} generated `field: T;` update-arg lines (partial)
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

const {{child}}Select = {
  id: true,
  {{parentId}}: true,
  {{CHILD_SELECT}}
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { id: true, firstName: true, lastName: true } },
} as const;

export type {{Child}}Row = {
  id: string;
  {{parentId}}: string;
  {{CHILD_ROW_FIELDS}}
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  author: { id: string; firstName: string | null; lastName: string | null } | null;
};

export async function list{{Child}}s(db: Db, {{parentId}}: string): Promise<{{Child}}Row[]> {
  return db.{{child_model}}.findMany({
    where: { {{parentId}}, softDelete: false },
    select: {{child}}Select,
    orderBy: { createdAt: 'desc' },
  }) as Promise<{{Child}}Row[]>;
}

export async function find{{Child}}ById(db: Db, id: string): Promise<{{Child}}Row | null> {
  return db.{{child_model}}.findFirst({
    where: { id, softDelete: false },
    select: {{child}}Select,
  }) as Promise<{{Child}}Row | null>;
}

export async function create{{Child}}(
  db: Db,
  data: {
    {{parentId}}: string;
    {{CHILD_CREATE_ARGS}}
    createdBy: string | null;
  },
): Promise<{{Child}}Row> {
  return db.{{child_model}}.create({ data, select: {{child}}Select }) as Promise<{{Child}}Row>;
}

export async function update{{Child}}(
  db: Db,
  id: string,
  data: Partial<{
    {{CHILD_UPDATE_ARGS}}
  }>,
): Promise<{{Child}}Row> {
  return db.{{child_model}}.update({ where: { id }, data, select: {{child}}Select }) as Promise<{{Child}}Row>;
}

export async function softDelete{{Child}}(db: Db, id: string): Promise<void> {
  await db.{{child_model}}.update({ where: { id }, data: { softDelete: true } });
}
