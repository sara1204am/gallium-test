/**
 * Form Engine — Component repository
 *
 * Covers `form_engine_component` CRUD plus the count-decorated list used by
 * the project dashboard (serviceCount / catalogCount / formCount /
 * analyzedFormCount). Counts are cheap COUNT queries, not JOINs.
 *
 * Query logic ported from:
 *   casper-zn45/backend/src/routes/form-engine-author/index.ts
 *   (GET /components, GET /components/:id, POST /components, PUT /components/:id,
 *    DELETE /components/:id, componentWithCounts helper)
 */

import type { PrismaClient } from '@prisma/client';
import type { FormEngineComponent } from '@ga10/shared';
import { nextRowId } from './uid';

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

// ─── Row → shared type ────────────────────────────────────────────────────────

type ComponentRow = Awaited<
  ReturnType<PrismaClient['form_engine_component']['findFirst']>
>;

export function componentRowToDto(c: NonNullable<ComponentRow>): FormEngineComponent {
  return {
    id: c.id,
    projectId: c.projectId,
    name: c.name,
    description: c.description,
    icon: c.icon,
    color: c.color,
    commonFields: Array.isArray(c.commonFields) ? (c.commonFields as unknown as FormEngineComponent['commonFields']) : [],
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

// ─── Count-decorated response (used by dashboard and project endpoint) ─────────

export interface ComponentWithCounts extends FormEngineComponent {
  serviceCount: number;
  catalogCount: number;
  formCount: number;
  analyzedFormCount: number;
}

export async function decorateComponentWithCounts(
  tx: Tx,
  component: FormEngineComponent,
): Promise<ComponentWithCounts> {
  const client = tx as PrismaClient;
  const [serviceCount, catalogCount, formCount, analyzedFormCount] = await Promise.all([
    client.form_engine_service.count({ where: { componentId: component.id } }),
    // REQ-20: authoring catalogs live in `catalog` (scope='project').
    client.catalog.count({ where: { scope: 'project', feComponentId: component.id } }),
    client.form_engine_workbench_form.count({ where: { componentId: component.id } }),
    client.form_engine_workbench_form.count({
      where: { componentId: component.id, status: 'analyzed' },
    }),
  ]);
  return { ...component, serviceCount, catalogCount, formCount, analyzedFormCount };
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/** List all components for a project, oldest first. */
export async function findComponentsByProject(
  tx: Tx,
  projectId: string,
): Promise<FormEngineComponent[]> {
  const rows = await (tx as PrismaClient).form_engine_component.findMany({
    where: { projectId },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map(componentRowToDto);
}

/** List with counts (project dashboard view). */
export async function findComponentsByProjectWithCounts(
  tx: Tx,
  projectId: string,
): Promise<ComponentWithCounts[]> {
  const components = await findComponentsByProject(tx, projectId);
  return Promise.all(components.map((c) => decorateComponentWithCounts(tx, c)));
}

/** Find a single component by id + project scope. */
export async function findComponentById(
  tx: Tx,
  projectId: string,
  componentId: string,
): Promise<FormEngineComponent | null> {
  const row = await (tx as PrismaClient).form_engine_component.findFirst({
    where: { id: componentId, projectId },
  });
  return row ? componentRowToDto(row) : null;
}

/** Find with counts. */
export async function findComponentByIdWithCounts(
  tx: Tx,
  projectId: string,
  componentId: string,
): Promise<ComponentWithCounts | null> {
  const component = await findComponentById(tx, projectId, componentId);
  if (!component) return null;
  return decorateComponentWithCounts(tx, component);
}

/** Create a component. Id is auto-generated via nextRowId. */
export async function createComponent(
  tx: Tx,
  data: {
    projectId: string;
    name: string;
    description?: string;
    icon?: string;
    color?: string;
  },
): Promise<FormEngineComponent> {
  const id = nextRowId('cmp');
  const row = await (tx as PrismaClient).form_engine_component.create({
    data: {
      id,
      projectId: data.projectId,
      name: data.name,
      description: data.description ?? '',
      icon: data.icon ?? '',
      color: data.color ?? '',
    },
  });
  return componentRowToDto(row);
}

/** Update mutable component fields. */
export async function updateComponent(
  tx: Tx,
  id: string,
  data: Partial<{
    name: string;
    description: string;
    icon: string;
    color: string;
    commonFields: unknown[];
  }>,
): Promise<FormEngineComponent> {
  const row = await (tx as PrismaClient).form_engine_component.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.icon !== undefined && { icon: data.icon }),
      ...(data.color !== undefined && { color: data.color }),
      ...(data.commonFields !== undefined && { commonFields: data.commonFields as never }),
      updatedAt: new Date(),
    },
  });
  return componentRowToDto(row);
}

/** Hard delete a component (cascades via FK). */
export async function deleteComponent(
  tx: Tx,
  projectId: string,
  componentId: string,
): Promise<void> {
  await (tx as PrismaClient).form_engine_component.deleteMany({
    where: { id: componentId, projectId },
  });
}

/**
 * Active-component filter: find the component currently selected on the
 * project for package building. Returns null when the project has no
 * activeComponentId or when the referenced component no longer exists.
 */
export async function findActiveComponent(
  tx: Tx,
  projectId: string,
  activeComponentId: string | null,
): Promise<FormEngineComponent | null> {
  if (!activeComponentId) return null;
  return findComponentById(tx, projectId, activeComponentId);
}
