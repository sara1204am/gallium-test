/**
 * Form Engine — Project repository (singleton)
 *
 * `form_engine_project` has exactly ONE row in Gallium (just like Casper).
 * All writes go through the Gallium single Prisma client; no dual-client.
 *
 * Query logic ported from:
 *   casper-zn45/backend/src/routes/form-engine-author/index.ts
 *   (resolveSingletonProjectId, GET /projects, PUT /projects/:id/active-component)
 */

import type { PrismaClient, Prisma } from '@prisma/client';
import type { FormEngineProject } from '@ga10/shared';

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

// ─── Row → shared type ────────────────────────────────────────────────────────

type ProjectRow = Awaited<ReturnType<PrismaClient['form_engine_project']['findFirst']>>;

export function projectRowToDto(p: NonNullable<ProjectRow>): FormEngineProject {
  return {
    id: p.id,
    name: p.name,
    code: p.code,
    description: p.description,
    languages: Array.isArray(p.languages) ? (p.languages as string[]) : ['en'],
    defaultLanguage: p.defaultLanguage,
    activeComponentId: p.activeComponentId ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/** Resolve the singleton project id (cheapest possible query). */
export async function resolveSingletonProjectId(tx: Tx): Promise<string | null> {
  const proj = await (tx as PrismaClient).form_engine_project.findFirst({
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return proj?.id ?? null;
}

/** Fetch the singleton project row. Returns null if none exists. */
export async function findProject(tx: Tx): Promise<FormEngineProject | null> {
  const row = await (tx as PrismaClient).form_engine_project.findFirst({
    orderBy: { createdAt: 'asc' },
  });
  return row ? projectRowToDto(row) : null;
}

/** Fetch project by id. */
export async function findProjectById(tx: Tx, id: string): Promise<FormEngineProject | null> {
  const row = await (tx as PrismaClient).form_engine_project.findUnique({ where: { id } });
  return row ? projectRowToDto(row) : null;
}

/**
 * Create the singleton project (first-run bootstrap).
 * Callers should check that no project row exists before calling this.
 */
export async function createProject(
  tx: Tx,
  data: {
    id: string;
    name: string;
    code?: string;
    description?: string;
    languages?: string[];
    defaultLanguage?: string;
  },
): Promise<FormEngineProject> {
  const row = await (tx as PrismaClient).form_engine_project.create({
    data: {
      id: data.id,
      name: data.name,
      code: data.code ?? '',
      description: data.description ?? '',
      languages: (data.languages ?? ['en']) as Prisma.InputJsonValue,
      defaultLanguage: data.defaultLanguage ?? 'en',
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
  const row = await (tx as PrismaClient).form_engine_project.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.code !== undefined && { code: data.code }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.languages !== undefined && { languages: data.languages as Prisma.InputJsonValue }),
      ...(data.defaultLanguage !== undefined && { defaultLanguage: data.defaultLanguage }),
      updatedAt: new Date(),
    },
  });
  return projectRowToDto(row);
}

/**
 * Set `activeComponentId` — the component the package builder slices on.
 * Pass `null` to clear (export all components).
 */
export async function setActiveComponent(
  tx: Tx,
  id: string,
  componentId: string | null,
): Promise<FormEngineProject> {
  const row = await (tx as PrismaClient).form_engine_project.update({
    where: { id },
    data: { activeComponentId: componentId, updatedAt: new Date() },
  });
  return projectRowToDto(row);
}
