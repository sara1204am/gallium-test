import { Prisma } from '@prisma/client';
import type { ImportFieldDef, ImportEntityDef } from '@ga10/shared/schemas/import-registry';
import { IMPORTABLE_MODELS } from '@ga10/shared/schemas/import-registry';
import {
  fieldLabel,
  getDocDescription,
  getUniqueFieldNames,
  isImportableField,
  prismaTypeToImportType,
} from './data-import-shared';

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
