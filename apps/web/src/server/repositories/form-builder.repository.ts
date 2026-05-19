// Form Builder v3 base — Prisma access for the four new tables.
// One file per concern would be over-engineering for what is mostly thin
// CRUD over related rows; the wrappers stay short so the service can read
// linearly.
import type { Prisma, PrismaClient } from '@prisma/client';

// ─── form_definition (read) ──────────────────────────────────────────────────

export async function findBySlugWithEverything(prisma: PrismaClient, slug: string) {
  return prisma.form_definition.findFirst({
    where: { slug, softDelete: false },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      version: true,
      fields: true,
      status: true,
      createdAt: true,
      fieldConfigs: {
        select: {
          id: true,
          fieldName: true,
          blocksJson: true,
          nlJson: true,
          meta: true,
          updatedAt: true,
        },
      },
      relations: {
        select: {
          id: true,
          fieldName: true,
          targetModel: true,
          targetField: true,
          displayField: true,
          casbinScope: true,
        },
      },
    },
  });
}

export async function updateFormFields(
  prisma: PrismaClient,
  formId: string,
  fields: Prisma.InputJsonValue,
  newVersion: number,
) {
  return prisma.form_definition.update({
    where: { id: formId },
    data: { fields, version: newVersion, updatedAt: Date.now() },
    select: { id: true, version: true, fields: true },
  });
}

// ─── form_definition_h (history) ─────────────────────────────────────────────

export async function snapshotVersion(
  prisma: PrismaClient,
  input: { formDefinitionId: string; version: number; schemaJson: Prisma.InputJsonValue; createdBy: string },
) {
  return prisma.form_definition_h.create({
    data: input,
    select: { id: true, version: true, createdAt: true },
  });
}

export async function listVersions(prisma: PrismaClient, formId: string) {
  return prisma.form_definition_h.findMany({
    where: { formDefinitionId: formId },
    select: {
      id: true,
      version: true,
      createdAt: true,
      createdBy: true,
      creator: { select: { firstName: true, lastName: true, email: true } },
    },
    orderBy: { version: 'desc' },
    take: 50,
  });
}

export async function findVersion(prisma: PrismaClient, formId: string, version: number) {
  return prisma.form_definition_h.findUnique({
    where: { formDefinitionId_version: { formDefinitionId: formId, version } },
    select: { id: true, version: true, schemaJson: true, createdAt: true },
  });
}

// ─── form_field_config (block config) ────────────────────────────────────────

export async function getFieldConfig(
  prisma: PrismaClient,
  formId: string,
  fieldName: string,
) {
  return prisma.form_field_config.findUnique({
    where: { formDefinitionId_fieldName: { formDefinitionId: formId, fieldName } },
    select: {
      id: true,
      fieldName: true,
      blocksJson: true,
      nlJson: true,
      meta: true,
      updatedAt: true,
    },
  });
}

export async function upsertFieldConfig(
  prisma: PrismaClient,
  input: {
    formDefinitionId: string;
    fieldName: string;
    blocksJson: Prisma.InputJsonValue;
    nlJson?: Prisma.InputJsonValue;
    meta?: Prisma.InputJsonValue;
  },
) {
  const now = Date.now();
  return prisma.form_field_config.upsert({
    where: {
      formDefinitionId_fieldName: {
        formDefinitionId: input.formDefinitionId,
        fieldName: input.fieldName,
      },
    },
    create: {
      formDefinitionId: input.formDefinitionId,
      fieldName: input.fieldName,
      blocksJson: input.blocksJson,
      nlJson: input.nlJson ?? {},
      meta: input.meta ?? {},
      updatedAt: now,
    },
    update: {
      blocksJson: input.blocksJson,
      ...(input.nlJson !== undefined ? { nlJson: input.nlJson } : {}),
      ...(input.meta !== undefined ? { meta: input.meta } : {}),
      updatedAt: now,
    },
    select: { id: true, fieldName: true, updatedAt: true },
  });
}

// ─── form_field_override (per-office) ────────────────────────────────────────

export async function listOverrides(prisma: PrismaClient, formId: string, officeId?: string) {
  return prisma.form_field_override.findMany({
    where: { formDefinitionId: formId, ...(officeId ? { officeId } : {}) },
    select: {
      id: true,
      fieldName: true,
      officeId: true,
      overrides: true,
    },
  });
}

export async function upsertOverride(
  prisma: PrismaClient,
  input: {
    formDefinitionId: string;
    fieldName: string;
    officeId: string;
    overrides: Prisma.InputJsonValue;
  },
) {
  const now = Date.now();
  return prisma.form_field_override.upsert({
    where: {
      formDefinitionId_fieldName_officeId: {
        formDefinitionId: input.formDefinitionId,
        fieldName: input.fieldName,
        officeId: input.officeId,
      },
    },
    create: { ...input, updatedAt: now },
    update: { overrides: input.overrides, updatedAt: now },
    select: { id: true, fieldName: true, officeId: true },
  });
}

// ─── form_relation (cross-table refs) ────────────────────────────────────────

export async function upsertRelation(
  prisma: PrismaClient,
  input: {
    formDefinitionId: string;
    fieldName: string;
    targetModel: string;
    targetField: string;
    displayField?: string | null;
    casbinScope?: string | null;
  },
) {
  return prisma.form_relation.upsert({
    where: {
      formDefinitionId_fieldName: {
        formDefinitionId: input.formDefinitionId,
        fieldName: input.fieldName,
      },
    },
    create: {
      formDefinitionId: input.formDefinitionId,
      fieldName: input.fieldName,
      targetModel: input.targetModel,
      targetField: input.targetField,
      displayField: input.displayField ?? null,
      casbinScope: input.casbinScope ?? null,
    },
    update: {
      targetModel: input.targetModel,
      targetField: input.targetField,
      displayField: input.displayField ?? null,
      casbinScope: input.casbinScope ?? null,
    },
    select: { id: true, fieldName: true },
  });
}
