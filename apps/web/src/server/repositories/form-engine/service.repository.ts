/**
 * Form Engine — Service repository
 *
 * Covers `fe_service` CRUD plus the count-decorated view and the N:N
 * form-assignment matrix (`fe_service_form`).
 *
 * Restored + adapted from master:
 *   - models `form_engine_service` / `form_engine_service_form` →
 *     `fe_service` / `fe_service_form`;
 *   - `updatedAt` is now `Float` epoch-ms;
 *   - the `sharedFields` column was dropped (common fields live on the
 *     component); removed from the DTO + writes.
 */

import type { I18nMap, FormEngineService } from '@ga10/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { nextRowId } from './uid';

type Tx = PrismaClient | Prisma.TransactionClient;

const nowEpoch = (): number => Date.now();

// ─── Row → shared type ────────────────────────────────────────────────────────

type ServiceRow = NonNullable<
  Awaited<ReturnType<PrismaClient['fe_service']['findFirst']>>
>;

export function serviceRowToDto(
  s: ServiceRow,
  formIds: string[] = [],
): FormEngineService {
  return {
    id: s.id,
    projectId: s.projectId,
    componentId: s.componentId ?? null,
    name: s.name,
    description: s.description,
    isDefault: s.isDefault,
    color: s.color ?? null,
    icon: s.icon ?? null,
    tabLabel: s.tabLabel ?? null,
    nameI18n: (s.nameI18n as I18nMap | null) ?? null,
    tabLabelI18n: (s.tabLabelI18n as I18nMap | null) ?? null,
    descriptionI18n: (s.descriptionI18n as I18nMap | null) ?? null,
    formIds,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt,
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
  const formCount = await (tx as PrismaClient).fe_service_form.count({
    where: { serviceId: service.id },
  });
  return { ...service, formCount };
}

async function serviceRowWithFormIds(
  tx: Tx,
  row: ServiceRow,
): Promise<FormEngineService> {
  const junctions = await (tx as PrismaClient).fe_service_form.findMany({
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
  const rows = await (tx as PrismaClient).fe_service.findMany({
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
  const row = await (tx as PrismaClient).fe_service.findFirst({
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
    isDefault?: boolean;
    color?: string | null;
    icon?: string | null;
    tabLabel?: string | null;
  },
): Promise<FormEngineService> {
  const id = nextRowId('svc');
  const row = await (tx as PrismaClient).fe_service.create({
    data: {
      id,
      projectId: data.projectId,
      name: data.name,
      description: data.description ?? '',
      componentId: data.componentId ?? null,
      isDefault: data.isDefault ?? false,
      color: data.color ?? null,
      icon: data.icon ?? null,
      tabLabel: data.tabLabel ?? null,
      updatedAt: nowEpoch(),
    },
  });
  return serviceRowToDto(row, []);
}

/**
 * Update mutable service fields. Branding/i18n keys use the present-in-object
 * pattern (explicit null clears); text keys are skipped when null.
 */
export async function updateService(
  tx: Tx,
  id: string,
  data: Partial<{
    name: string | null;
    description: string | null;
    isDefault: boolean;
    color: string | null;
    icon: string | null;
    tabLabel: string | null;
    nameI18n: Record<string, string> | null;
    tabLabelI18n: Record<string, string> | null;
    descriptionI18n: Record<string, string> | null;
  }>,
): Promise<void> {
  await (tx as PrismaClient).fe_service.update({
    where: { id },
    data: {
      ...(data.name != null && { name: data.name }),
      ...(data.description != null && { description: data.description }),
      ...(data.isDefault !== undefined && { isDefault: data.isDefault }),
      ...('color' in data && { color: data.color }),
      ...('icon' in data && { icon: data.icon }),
      ...('tabLabel' in data && { tabLabel: data.tabLabel }),
      ...('nameI18n' in data && {
        nameI18n: data.nameI18n as Prisma.InputJsonValue,
      }),
      ...('tabLabelI18n' in data && {
        tabLabelI18n: data.tabLabelI18n as Prisma.InputJsonValue,
      }),
      ...('descriptionI18n' in data && {
        descriptionI18n: data.descriptionI18n as Prisma.InputJsonValue,
      }),
      updatedAt: nowEpoch(),
    },
  });
}

/** Hard delete a service + its junction rows (cascade handles FK). */
export async function deleteService(
  tx: Tx,
  projectId: string,
  serviceId: string,
): Promise<void> {
  await (tx as PrismaClient).fe_service_form.deleteMany({ where: { serviceId } });
  await (tx as PrismaClient).fe_service.deleteMany({
    where: { id: serviceId, projectId },
  });
}

// ─── Service-form junction (N:N assignment matrix) ────────────────────────────

/** Get form ids assigned to a service, sorted by title. */
export async function getServiceFormIds(
  tx: Tx,
  serviceId: string,
): Promise<string[]> {
  const rows = await (tx as PrismaClient).fe_service_form.findMany({
    where: { serviceId },
    include: { form: { select: { title: true } } },
    orderBy: { form: { title: 'asc' } },
  });
  return rows.map((r) => r.formId);
}

/**
 * Replace the complete N:N form assignment for a service: delete all current
 * junctions, then insert the new ones, in one transaction.
 */
export async function replaceServiceForms(
  tx: Tx,
  serviceId: string,
  formIds: string[],
): Promise<void> {
  const client = tx as PrismaClient;
  await client.fe_service_form.deleteMany({ where: { serviceId } });
  if (formIds.length) {
    await client.fe_service_form.createMany({
      data: formIds.map((formId) => ({ serviceId, formId })),
      skipDuplicates: true,
    });
  }
}

/** Remove a single form-service association. */
export async function removeServiceForm(
  tx: Tx,
  serviceId: string,
  formId: string,
): Promise<void> {
  await (tx as PrismaClient).fe_service_form.deleteMany({
    where: { serviceId, formId },
  });
}

/** Add a single form-service association (upsert-safe). */
export async function addServiceForm(
  tx: Tx,
  serviceId: string,
  formId: string,
): Promise<void> {
  await (tx as PrismaClient).fe_service_form.upsert({
    where: { serviceId_formId: { serviceId, formId } },
    create: { serviceId, formId },
    update: {},
  });
}
