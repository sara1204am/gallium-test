/**
 * Form Engine — Project repository (singleton)
 *
 * `fe_project` has exactly ONE row in Gallium. Restored + adapted from master:
 *   - model `form_engine_project` → `fe_project`;
 *   - `updatedAt` is now `Float` epoch-ms (was `DateTime`).
 */

import type { Prisma, PrismaClient } from '@prisma/client';
import type { FormEngineProject } from '@ga10/shared';

type Tx = PrismaClient | Prisma.TransactionClient;

// epoch-ms `updatedAt` — the legacy Float convention (prisma.md).
const nowEpoch = (): number => Date.now();

// ─── Row → shared type ────────────────────────────────────────────────────────

type ProjectRow = NonNullable<
  Awaited<ReturnType<PrismaClient['fe_project']['findFirst']>>
>;

export function projectRowToDto(p: ProjectRow): FormEngineProject {
  return {
    id: p.id,
    name: p.name,
    code: p.code,
    description: p.description,
    languages: Array.isArray(p.languages) ? (p.languages as string[]) : ['en'],
    defaultLanguage: p.defaultLanguage,
    activeComponentId: p.activeComponentId ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt,
  };
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/** Resolve the singleton project id (cheapest possible query). */
export async function resolveSingletonProjectId(tx: Tx): Promise<string | null> {
  const proj = await (tx as PrismaClient).fe_project.findFirst({
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return proj?.id ?? null;
}

/** Fetch the singleton project row. Returns null if none exists. */
export async function findProject(tx: Tx): Promise<FormEngineProject | null> {
  const row = await (tx as PrismaClient).fe_project.findFirst({
    orderBy: { createdAt: 'asc' },
  });
  return row ? projectRowToDto(row) : null;
}

/** Fetch project by id. */
export async function findProjectById(
  tx: Tx,
  id: string,
): Promise<FormEngineProject | null> {
  const row = await (tx as PrismaClient).fe_project.findUnique({ where: { id } });
  return row ? projectRowToDto(row) : null;
}

/**
 * Create the singleton project (first-run bootstrap). Callers should check that
 * no project row exists before calling this.
 */
export async function createProject(
  tx: Tx,
  data: {
    id?: string;
    name: string;
    code?: string;
    description?: string;
    languages?: string[];
    defaultLanguage?: string;
  },
): Promise<FormEngineProject> {
  const row = await (tx as PrismaClient).fe_project.create({
    data: {
      ...(data.id ? { id: data.id } : {}),
      name: data.name,
      code: data.code ?? '',
      description: data.description ?? '',
      languages: (data.languages ?? ['en']) as Prisma.InputJsonValue,
      defaultLanguage: data.defaultLanguage ?? 'en',
      updatedAt: nowEpoch(),
    },
  });
  return projectRowToDto(row);
}

/** Update mutable project fields. */
export async function updateProject(
  tx: Tx,
  id: string,
  data: Partial<{
    name: string;
    code: string;
    description: string;
    languages: string[];
    defaultLanguage: string;
  }>,
): Promise<FormEngineProject> {
  const row = await (tx as PrismaClient).fe_project.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.code !== undefined && { code: data.code }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.languages !== undefined && {
        languages: data.languages as Prisma.InputJsonValue,
      }),
      ...(data.defaultLanguage !== undefined && {
        defaultLanguage: data.defaultLanguage,
      }),
      updatedAt: nowEpoch(),
    },
  });
  return projectRowToDto(row);
}

/**
 * Set `activeComponentId` — the component the package builder slices on. Pass
 * `null` to clear.
 */
export async function setActiveComponent(
  tx: Tx,
  id: string,
  componentId: string | null,
): Promise<FormEngineProject> {
  const row = await (tx as PrismaClient).fe_project.update({
    where: { id },
    data: { activeComponentId: componentId, updatedAt: nowEpoch() },
  });
  return projectRowToDto(row);
}
