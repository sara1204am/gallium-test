/**
 * Form Engine — Service repository
 *
 * Covers `form_engine_service` CRUD plus the count-decorated view and the
 * N:N form-assignment matrix (`form_engine_service_form`).
 *
 * Query logic ported from:
 *   casper-zn45/backend/src/routes/form-engine-author/index.ts
 *   (GET/POST/PUT/DELETE /services, GET/PUT/DELETE /services/:id/forms,
 *    serviceWithCounts helper)
 */

import type { PrismaClient } from '@prisma/client';
import type { FormEngineService } from '@ga10/shared';
import { nextRowId } from './uid';

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

// ─── Row → shared type ────────────────────────────────────────────────────────

type ServiceRow = Awaited<
  ReturnType<PrismaClient['form_engine_service']['findFirst']>
>;

export function serviceRowToDto(s: NonNullable<ServiceRow>, formIds: string[] = []): FormEngineService {
  return {
    id: s.id,
    projectId: s.projectId,
    componentId: s.componentId ?? null,
    name: s.name,
    description: s.description,
    sharedFields: Array.isArray(s.sharedFields) ? (s.sharedFields as unknown as FormEngineService['sharedFields']) : [],
    isDefault: s.isDefault,
    color: s.color ?? null,
    icon: s.icon ?? null,
    tabLabel: s.tabLabel ?? null,
    nameI18n: s.nameI18n ? (s.nameI18n as FormEngineService['nameI18n']) : null,
    tabLabelI18n: s.tabLabelI18n ? (s.tabLabelI18n as FormEngineService['tabLabelI18n']) : null,
    descriptionI18n: s.descriptionI18n ? (s.descriptionI18n as FormEngineService['descriptionI18n']) : null,
    formIds,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

// ─── Count-decorated view ─────────────────────────────────────────────────────

export interface ServiceWithFormCount extends FormEngineService {
  formCount: number;
}

export async function decorateServiceWithFormCount(
  tx: Tx,
  service: FormEngineService,
): Promise<ServiceWithFormCount> {
  const formCount = await (tx as PrismaClient).form_engine_service_form.count({
    where: { serviceId: service.id },
  });
  return { ...service, formCount };
}

async function serviceRowWithFormIds(
  tx: Tx,
  row: NonNullable<ServiceRow>,
): Promise<FormEngineService> {
  const junctions = await (tx as PrismaClient).form_engine_service_form.findMany({
    where: { serviceId: row.id },
    include: { form: { select: { title: true } } },
    orderBy: { form: { title: 'asc' } },
  });
  const formIds = junctions.map((j) => j.formId);
  return serviceRowToDto(row, formIds);
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/** List services for a project, optionally filtered by component. */
export async function findServicesByProject(
  tx: Tx,
  projectId: string,
  componentId?: string,
): Promise<FormEngineService[]> {
  const rows = await (tx as PrismaClient).form_engine_service.findMany({
    where: { projectId, ...(componentId ? { componentId } : {}) },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
  return Promise.all(rows.map((r) => serviceRowWithFormIds(tx, r)));
}

/** List with formCount decoration (workbench project list). */
export async function findServicesByProjectWithCounts(
  tx: Tx,
  projectId: string,
  componentId?: string,
): Promise<ServiceWithFormCount[]> {
  const services = await findServicesByProject(tx, projectId, componentId);
  return Promise.all(services.map((s) => decorateServiceWithFormCount(tx, s)));
}

/** Find a single service by id + project scope. */
export async function findServiceById(
  tx: Tx,
  projectId: string,
  serviceId: string,
): Promise<FormEngineService | null> {
  const row = await (tx as PrismaClient).form_engine_service.findFirst({
    where: { id: serviceId, projectId },
  });
  if (!row) return null;
  return serviceRowWithFormIds(tx, row);
}

/** Find with formCount. */
export async function findServiceByIdWithCount(
  tx: Tx,
  projectId: string,
  serviceId: string,
): Promise<ServiceWithFormCount | null> {
  const service = await findServiceById(tx, projectId, serviceId);
  if (!service) return null;
  return decorateServiceWithFormCount(tx, service);
}

/** Create a service. Id is auto-generated. */
export async function createService(
  tx: Tx,
  data: {
    projectId: string;
    name: string;
    description?: string;
    componentId?: string | null;
    color?: string | null;
    icon?: string | null;
    tabLabel?: string | null;
  },
): Promise<FormEngineService> {
  const id = nextRowId('svc');
  const row = await (tx as PrismaClient).form_engine_service.create({
    data: {
      id,
      projectId: data.projectId,
      name: data.name,
      description: data.description ?? '',
      componentId: data.componentId ?? null,
      color: data.color ?? null,
      icon: data.icon ?? null,
      tabLabel: data.tabLabel ?? null,
    },
  });
  return serviceRowToDto(row, []);
}

/**
 * Update mutable service fields. Fields absent from `data` are left untouched.
 * Presence in the object (even with a null value) triggers the update — mirrors
 * Casper's `__unset__` sentinel pattern via the `in data` check at the caller.
 */
export async function updateService(
  tx: Tx,
  id: string,
  data: Partial<{
    name: string | null;
    description: string | null;
    sharedFields: unknown[] | null;
    color: string | null;
    icon: string | null;
    tabLabel: string | null;
    nameI18n: Record<string, string> | null;
    tabLabelI18n: Record<string, string> | null;
    descriptionI18n: Record<string, string> | null;
  }>,
): Promise<void> {
  await (tx as PrismaClient).form_engine_service.update({
    where: { id },
    data: {
      ...(data.name != null && { name: data.name }),
      ...(data.description != null && { description: data.description }),
      ...(data.sharedFields !== undefined && { sharedFields: (data.sharedFields ?? []) as never }),
      ...('color' in data && { color: data.color }),
      ...('icon' in data && { icon: data.icon }),
      ...('tabLabel' in data && { tabLabel: data.tabLabel }),
      ...('nameI18n' in data && { nameI18n: data.nameI18n as never }),
      ...('tabLabelI18n' in data && { tabLabelI18n: data.tabLabelI18n as never }),
      ...('descriptionI18n' in data && { descriptionI18n: data.descriptionI18n as never }),
      updatedAt: new Date(),
    },
  });
}

/** Hard delete a service + its junction rows (cascade handles FK). */
export async function deleteService(
  tx: Tx,
  projectId: string,
  serviceId: string,
): Promise<void> {
  await (tx as PrismaClient).form_engine_service_form.deleteMany({ where: { serviceId } });
  await (tx as PrismaClient).form_engine_service.deleteMany({
    where: { id: serviceId, projectId },
  });
}

// ─── Service-form junction (N:N assignment matrix) ────────────────────────────

/** Get form ids assigned to a service, sorted by title. */
export async function getServiceFormIds(tx: Tx, serviceId: string): Promise<string[]> {
  const rows = await (tx as PrismaClient).form_engine_service_form.findMany({
    where: { serviceId },
    include: { form: { select: { title: true } } },
    orderBy: { form: { title: 'asc' } },
  });
  return rows.map((r) => r.formId);
}

/**
 * Replace the complete N:N form assignment for a service in a single
 * transaction: delete all current junctions, then insert the new ones.
 */
export async function replaceServiceForms(
  tx: Tx,
  serviceId: string,
  formIds: string[],
): Promise<void> {
  await (tx as PrismaClient).$transaction([
    (tx as PrismaClient).form_engine_service_form.deleteMany({ where: { serviceId } }),
    ...(formIds.length
      ? formIds.map((formId) =>
          (tx as PrismaClient).form_engine_service_form.create({
            data: { serviceId, formId },
          }),
        )
      : []),
  ]);
}

/** Remove a single form-service association. */
export async function removeServiceForm(
  tx: Tx,
  serviceId: string,
  formId: string,
): Promise<void> {
  await (tx as PrismaClient).form_engine_service_form.deleteMany({
    where: { serviceId, formId },
  });
}

/** Add a single form-service association (upsert-safe). */
export async function addServiceForm(
  tx: Tx,
  serviceId: string,
  formId: string,
): Promise<void> {
  await (tx as PrismaClient).form_engine_service_form.upsert({
    where: { serviceId_formId: { serviceId, formId } },
    create: { serviceId, formId },
    update: {},
  });
}
