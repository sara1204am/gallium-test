/**
 * Form Engine — Component repository
 *
 * Covers `fe_component` CRUD plus the count-decorated list used by the project
 * dashboard (serviceCount / catalogCount / formCount / analyzedFormCount).
 *
 * Restored + adapted from master:
 *   - model `form_engine_component` → `fe_component`;
 *   - `updatedAt` is now `Float` epoch-ms;
 *   - `commonFields` + `active` are real columns on the DTO/model now;
 *   - counts: services/forms from `fe_*`, catalogs from `catalog`
 *     (scope='project', feComponentId).
 */

import type { Prisma, PrismaClient } from '@prisma/client';
import type { FieldElement, FormEngineComponent } from '@ga10/shared';
import { nextRowId } from './uid';

type Tx = PrismaClient | Prisma.TransactionClient;

const nowEpoch = (): number => Date.now();

// ─── Row → shared type ────────────────────────────────────────────────────────

type ComponentRow = NonNullable<
  Awaited<ReturnType<PrismaClient['fe_component']['findFirst']>>
>;

export function componentRowToDto(c: ComponentRow): FormEngineComponent {
  return {
    id: c.id,
    projectId: c.projectId,
    name: c.name,
    description: c.description,
    icon: c.icon,
    color: c.color,
    commonFields: Array.isArray(c.commonFields)
      ? (c.commonFields as unknown as FieldElement[])
      : [],
    active: c.active,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt,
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
  const [serviceCount, catalogCount, formCount, analyzedFormCount] =
    await Promise.all([
      client.fe_service.count({ where: { componentId: component.id } }),
      client.catalog.count({
        where: { scope: 'project', feComponentId: component.id },
      }),
      client.fe_workbench_form.count({
        where: { componentId: component.id, softDelete: false },
      }),
      client.fe_workbench_form.count({
        where: {
          componentId: component.id,
          status: 'analyzed',
          softDelete: false,
        },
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
  const rows = await (tx as PrismaClient).fe_component.findMany({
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
  const row = await (tx as PrismaClient).fe_component.findFirst({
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
    active?: boolean;
  },
): Promise<FormEngineComponent> {
  const id = nextRowId('cmp');
  const row = await (tx as PrismaClient).fe_component.create({
    data: {
      id,
      projectId: data.projectId,
      name: data.name,
      description: data.description ?? '',
      icon: data.icon ?? '',
      color: data.color ?? '',
      active: data.active ?? true,
      updatedAt: nowEpoch(),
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
    active: boolean;
    commonFields: unknown[];
  }>,
): Promise<FormEngineComponent> {
  const row = await (tx as PrismaClient).fe_component.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.icon !== undefined && { icon: data.icon }),
      ...(data.color !== undefined && { color: data.color }),
      ...(data.active !== undefined && { active: data.active }),
      ...(data.commonFields !== undefined && {
        commonFields: data.commonFields as Prisma.InputJsonValue,
      }),
      updatedAt: nowEpoch(),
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
  await (tx as PrismaClient).fe_component.deleteMany({
    where: { id: componentId, projectId },
  });
}

/**
 * Active-component filter: find the component currently selected on the project
 * for package building. Returns null when the project has no activeComponentId
 * or when the referenced component no longer exists.
 */
export async function findActiveComponent(
  tx: Tx,
  projectId: string,
  activeComponentId: string | null,
): Promise<FormEngineComponent | null> {
  if (!activeComponentId) return null;
  return findComponentById(tx, projectId, activeComponentId);
}
