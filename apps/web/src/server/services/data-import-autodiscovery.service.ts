import { Prisma } from '@prisma/client';
import type { ImportFieldDef, ImportEntityDef, ImportFieldType } from '@ga10/shared/schemas/import-registry';
import { IMPORTABLE_MODELS } from '@ga10/shared/schemas/import-registry';

const EXCLUDED_FIELDS = new Set([
  'id', 'createdAt', 'updatedAt', 'password', 'softDelete',
  'version', 'lastSyncedAt', 'objectField', 'photo',
  'verificationToken', 'verificationTokenExpiresAt',
  'emailVerified', 'profileImage',
  'passwordChangedAt', 'passkeyRecoveryCodesHash', 'passkeyRecoveryGeneratedAt',
  'firstLoginCompletedAt', 'geocodedAt', 'geocodingProvider',
  'latitude', 'longitude', 'gravatarHash',
  'aiMonthlyLimitUsd', 'gpsCoordinates', 'hours',
  'teacherCt',
]);

const TYPE_MAP: Record<string, ImportFieldType> = {
  String: 'string',
  Int: 'number',
  Float: 'number',
  Boolean: 'boolean',
  DateTime: 'date',
};

function prismaTypeToImportType(prismaType: string): ImportFieldType {
  return TYPE_MAP[prismaType] ?? 'string';
}

function fieldLabel(name: string): string {
  return name
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (s) => s.toUpperCase())
    .replace(/Ct\b/g, '')
    .trim();
}

function isImportableField(field: {
  name: string;
  kind: string;
  isId: boolean;
  hasDefaultValue: boolean;
}): boolean {
  if (field.kind !== 'scalar') return false;
  if (field.isId) return false;
  if (EXCLUDED_FIELDS.has(field.name)) return false;
  return true;
}

function getUniqueFieldNames(modelName: string): Set<string> {
  const model = Prisma.dmmf.datamodel.models.find((m) => m.name === modelName);
  if (!model) return new Set();

  const unique = new Set<string>();

  for (const idx of model.uniqueIndexes ?? []) {
    for (const f of idx.fields) {
      unique.add(f);
    }
  }

  return unique;
}

function getDocDescription(model: {
  documentation?: string | null;
}): string | undefined {
  if (!model.documentation) return undefined;
  return model.documentation.split('\n')[0] || undefined;
}

export function discoverImportableModels(): ImportEntityDef[] {
  const models = Prisma.dmmf.datamodel.models;
  const result: ImportEntityDef[] = [];

  for (const modelName of IMPORTABLE_MODELS) {
    const model = models.find((m) => m.name === modelName);
    if (!model) continue;

    const uniqueFields = getUniqueFieldNames(modelName);
    const fields: ImportFieldDef[] = [];

    for (const field of model.fields) {
      if (!isImportableField(field)) continue;

      fields.push({
        name: field.name,
        label: fieldLabel(field.name),
        type: prismaTypeToImportType(field.type),
        required: field.isRequired && !field.hasDefaultValue,
        unique: uniqueFields.has(field.name),
      });
    }

    result.push({
      entityType: modelName,
      label: fieldLabel(modelName),
      description: getDocDescription(model),
      fields,
    });
  }

  return result;
}

export function discoverEntityFields(entityType: string): ImportFieldDef[] {
  const models = Prisma.dmmf.datamodel.models;
  const model = models.find((m) => m.name === entityType);
  if (!model) return [];

  const uniqueFields = getUniqueFieldNames(entityType);
  const fields: ImportFieldDef[] = [];

  for (const field of model.fields) {
    if (!isImportableField(field)) continue;

    fields.push({
      name: field.name,
      label: fieldLabel(field.name),
      type: prismaTypeToImportType(field.type),
      required: field.isRequired && !field.hasDefaultValue,
      unique: uniqueFields.has(field.name),
    });
  }

  return fields;
}

export function discoverImportableModelNames(): string[] {
  const modelNames = new Set(Prisma.dmmf.datamodel.models.map((m) => m.name));
  return IMPORTABLE_MODELS.filter((name) => modelNames.has(name));
}
