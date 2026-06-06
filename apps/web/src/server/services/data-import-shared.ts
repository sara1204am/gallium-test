import { Prisma } from '@prisma/client';
import type { ImportFieldType } from '@ga10/shared/schemas/import-registry';

export const EXCLUDED_FIELDS = new Set([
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

export const PRISMA_TYPE_MAP: Record<string, ImportFieldType> = {
  String: 'string',
  Int: 'number',
  Float: 'number',
  Boolean: 'boolean',
  DateTime: 'date',
};

export function prismaTypeToImportType(prismaType: string): ImportFieldType {
  return PRISMA_TYPE_MAP[prismaType] ?? 'string';
}

export function fieldLabel(name: string): string {
  return name
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (s) => s.toUpperCase())
    .replace(/Ct\b/g, '')
    .trim();
}

export function getEntityModelName(entityType: string): string {
  return entityType;
}

export function getUniqueFieldNames(modelName: string): Set<string> {
  const model = Prisma.dmmf.datamodel.models.find((m) => m.name === modelName);
  if (!model) return new Set();

  const unique = new Set<string>();
  for (const idx of model.uniqueIndexes ?? []) {
    for (const f of idx.fields) unique.add(f);
  }
  return unique;
}

export function getDocDescription(model: {
  documentation?: string | null;
}): string | undefined {
  if (!model.documentation) return undefined;
  return model.documentation.split('\n')[0] || undefined;
}

export function isImportableField(field: {
  name: string;
  kind: string;
  isId: boolean;
}): boolean {
  if (field.kind !== 'scalar') return false;
  if (field.isId) return false;
  if (EXCLUDED_FIELDS.has(field.name)) return false;
  return true;
}
