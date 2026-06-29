import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../../http/context';
import { ForbiddenError, NotFoundError } from '../../http/errors';
import { enforce } from '../../auth/acl';

export interface FieldOverride {
  visible?: boolean;
  required?: boolean;
  defaultValue?: unknown;
  labelOverride?: Record<string, string>;
}

export interface SectionOverride {
  visible?: boolean;
  collapsed?: boolean;
}

export interface ProfileConfigInput {
  scopeType: 'user' | 'role' | 'office';
  scopeId: string;
  priority?: number;
  fieldOverrides?: Record<string, FieldOverride>;
  sectionOverrides?: Record<string, SectionOverride>;
}

export interface ProfileConfigResult {
  id: string;
  formDefinitionId: string;
  scopeType: string;
  scopeId: string;
  priority: number;
  fieldOverrides: Record<string, FieldOverride>;
  sectionOverrides: Record<string, SectionOverride>;
}

const SCOPE_PRIORITIES: Record<string, number> = {
  user: 100,
  role: 50,
  office: 10,
};

export async function upsertProfileConfig(
  ctx: RequestContext,
  formDefinitionId: string,
  input: ProfileConfigInput,
): Promise<ProfileConfigResult> {
  const allowed = await enforce(ctx.user?.roles ?? [], 'form-engine:profile-config', 'admin');
  if (!allowed) throw new ForbiddenError('profile_config_denied');

  const form = await ctx.prisma.form_definition.findUnique({ where: { id: formDefinitionId } });
  if (!form) throw new NotFoundError('form_not_found');

  const priority = input.priority ?? SCOPE_PRIORITIES[input.scopeType] ?? 0;

  // fieldOverrides/sectionOverrides are JSON columns; cast the typed override maps
  // to Prisma's InputJsonValue (structurally JSON-compatible).
  const config = await ctx.prisma.form_profile_config.upsert({
    where: {
      formDefinitionId_scopeType_scopeId: {
        formDefinitionId,
        scopeType: input.scopeType,
        scopeId: input.scopeId,
      },
    },
    update: {
      priority,
      fieldOverrides: (input.fieldOverrides ?? {}) as unknown as Prisma.InputJsonValue,
      sectionOverrides: (input.sectionOverrides ?? {}) as unknown as Prisma.InputJsonValue,
      updatedAt: Date.now(),
    },
    create: {
      formDefinitionId,
      scopeType: input.scopeType,
      scopeId: input.scopeId,
      priority,
      fieldOverrides: (input.fieldOverrides ?? {}) as unknown as Prisma.InputJsonValue,
      sectionOverrides: (input.sectionOverrides ?? {}) as unknown as Prisma.InputJsonValue,
    },
  });

  return config as ProfileConfigResult;
}

export async function loadProfileConfigs(
  ctx: RequestContext,
  formDefinitionId: string,
  userId: string,
  roleIds: string[],
  officeId?: string,
): Promise<Array<{
  scopeType: string;
  scopeId: string;
  priority: number;
  fieldOverrides: Record<string, FieldOverride>;
  sectionOverrides: Record<string, SectionOverride>;
}>> {
  const configs = await ctx.prisma.form_profile_config.findMany({
    where: {
      formDefinitionId,
      OR: [
        { scopeType: 'user', scopeId: userId },
        { scopeType: 'role', scopeId: { in: roleIds } },
        ...(officeId ? [{ scopeType: 'office', scopeId: officeId }] : []),
      ],
    },
    orderBy: { priority: 'desc' },
  });

  return configs.map(c => ({
    scopeType: c.scopeType,
    scopeId: c.scopeId,
    priority: c.priority,
    fieldOverrides: (c.fieldOverrides as Record<string, FieldOverride>) ?? {},
    sectionOverrides: (c.sectionOverrides as Record<string, SectionOverride>) ?? {},
  }));
}

export function mergeOverrides(
  configs: Array<{
    fieldOverrides: Record<string, FieldOverride>;
    sectionOverrides: Record<string, SectionOverride>;
  }>,
): {
  mergedFieldOverrides: Record<string, Partial<FieldOverride>>;
  mergedSectionOverrides: Record<string, Partial<SectionOverride>>;
} {
  const mergedFieldOverrides: Record<string, Partial<FieldOverride>> = {};
  const mergedSectionOverrides: Record<string, Partial<SectionOverride>> = {};

  for (const config of configs) {
    for (const [fieldKey, override] of Object.entries(config.fieldOverrides)) {
      if (!mergedFieldOverrides[fieldKey]) mergedFieldOverrides[fieldKey] = {};
      if (override.visible !== undefined && mergedFieldOverrides[fieldKey].visible === undefined)
        mergedFieldOverrides[fieldKey].visible = override.visible;
      if (override.required !== undefined && mergedFieldOverrides[fieldKey].required === undefined)
        mergedFieldOverrides[fieldKey].required = override.required;
      if (override.defaultValue !== undefined && mergedFieldOverrides[fieldKey].defaultValue === undefined)
        mergedFieldOverrides[fieldKey].defaultValue = override.defaultValue;
      if (override.labelOverride && mergedFieldOverrides[fieldKey].labelOverride === undefined)
        mergedFieldOverrides[fieldKey].labelOverride = override.labelOverride;
    }

    for (const [sectionKey, override] of Object.entries(config.sectionOverrides)) {
      if (!mergedSectionOverrides[sectionKey]) mergedSectionOverrides[sectionKey] = {};
      if (override.visible !== undefined && mergedSectionOverrides[sectionKey].visible === undefined)
        mergedSectionOverrides[sectionKey].visible = override.visible;
      if (override.collapsed !== undefined && mergedSectionOverrides[sectionKey].collapsed === undefined)
        mergedSectionOverrides[sectionKey].collapsed = override.collapsed;
    }
  }

  return { mergedFieldOverrides, mergedSectionOverrides };
}

export function applyOverrides(
  schema: import('@ga10/shared').FormField[],
  overrides: {
    mergedFieldOverrides: Record<string, Partial<FieldOverride>>;
    mergedSectionOverrides: Record<string, Partial<SectionOverride>>;
  },
): import('@ga10/shared').FormField[] {
  return schema
    .filter(field => {
      const override = overrides.mergedFieldOverrides[field.name];
      return override?.visible !== false;
    })
    .map(field => {
      const override = overrides.mergedFieldOverrides[field.name];
      if (!override) return field;
      const modified = { ...field };
      if (override.required !== undefined) modified.required = override.required;
      if (override.defaultValue !== undefined) (modified as typeof modified & { defaultValue?: unknown }).defaultValue = override.defaultValue;
      return modified;
    });
}
