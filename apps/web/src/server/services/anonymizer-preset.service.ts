import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError, NotFoundError } from '../http/errors';
import { faker } from '@faker-js/faker';
import {
  ANONYMIZER_SYSTEM_PRESETS,
  type AnonymizerPreset,
  type AnonymizerSystemPreset,
  isValidFakerRule,
} from '@ga10/shared/types/anonymizer';
import { resolveFakerValue, coerceFakerValue } from '@ga10/shared/anonymizer-faker';
import {
  anonymizerPresetCreateSchema,
  anonymizerPresetPreviewSchema,
  anonymizerPresetUpdateSchema,
  type AnonymizerPresetCreateInput,
  type AnonymizerPresetUpdateInput,
} from '../http/schemas/anonymizer-preset';
import {
  listPresets,
  getPreset,
  createPreset,
  updatePreset,
  deletePreset,
} from '../repositories/anonymizer-preset.repository';

function requireRead(ctx: RequestContext): void {
  const roles = ctx.user?.roles ?? [];
  if (!roles.includes('admin') && !roles.includes('super_admin')) throw new ForbiddenError();
}

function requireWrite(ctx: RequestContext): string {
  const roles = ctx.user?.roles ?? [];
  if (!roles.includes('admin') && !roles.includes('super_admin')) throw new ForbiddenError();
  if (!ctx.user) throw new ForbiddenError();
  return ctx.user.id;
}

export interface AnonymizerPresetsListDto {
  system: AnonymizerSystemPreset[];
  custom: AnonymizerPreset[];
}

export async function listPresetsService(ctx: RequestContext): Promise<AnonymizerPresetsListDto> {
  requireRead(ctx);
  const [custom, system] = await Promise.all([listPresets(ctx.prisma), Promise.resolve(ANONYMIZER_SYSTEM_PRESETS)]);
  return { system, custom };
}

export async function getPresetService(ctx: RequestContext, id: string): Promise<AnonymizerPreset> {
  requireRead(ctx);
  const row = await getPreset(ctx.prisma, id);
  if (!row) throw new NotFoundError('preset_not_found');
  return row;
}

export async function createPresetService(
  ctx: RequestContext,
  raw: unknown,
): Promise<AnonymizerPreset> {
  const createdBy = requireWrite(ctx);
  const parsed = anonymizerPresetCreateSchema.safeParse(raw);
  if (!parsed.success) throw new BadRequestError('invalid_preset_payload');
  if (!isValidFakerRule(parsed.data.rule)) throw new BadRequestError('invalid_faker_rule');
  const input: AnonymizerPresetCreateInput = parsed.data;
  return createPreset(ctx.prisma, {
    name: input.name.trim(),
    description: input.description?.trim() || null,
    rule: input.rule,
    icon: input.icon?.trim() || null,
    createdBy,
  });
}

export async function updatePresetService(
  ctx: RequestContext,
  id: string,
  raw: unknown,
): Promise<AnonymizerPreset> {
  requireWrite(ctx);
  const parsed = anonymizerPresetUpdateSchema.safeParse(raw);
  if (!parsed.success) throw new BadRequestError('invalid_preset_payload');
  if (parsed.data.rule !== undefined && !isValidFakerRule(parsed.data.rule)) {
    throw new BadRequestError('invalid_faker_rule');
  }
  const existing = await getPreset(ctx.prisma, id);
  if (!existing) throw new NotFoundError('preset_not_found');
  const input: AnonymizerPresetUpdateInput = parsed.data;
  return updatePreset(ctx.prisma, id, {
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
    ...(input.rule !== undefined ? { rule: input.rule } : {}),
    ...(input.icon !== undefined ? { icon: input.icon?.trim() || null } : {}),
  });
}

export async function deletePresetService(ctx: RequestContext, id: string): Promise<void> {
  requireWrite(ctx);
  const existing = await getPreset(ctx.prisma, id);
  if (!existing) throw new NotFoundError('preset_not_found');
  await deletePreset(ctx.prisma, id);
}

export interface AnonymizerPresetPreviewDto {
  rule: string;
  value: string;
}

export async function previewService(ctx: RequestContext, raw: unknown): Promise<AnonymizerPresetPreviewDto> {
  requireRead(ctx);
  const parsed = anonymizerPresetPreviewSchema.safeParse(raw);
  if (!parsed.success) throw new BadRequestError('invalid_rule');
  const rule = parsed.data.rule;
  const raw2 = resolveFakerValue(rule, faker as unknown as { [s: string]: unknown });
  if (raw2 === undefined) throw new BadRequestError('unresolvable_rule');
  const coerced = coerceFakerValue(raw2, 'string');
  return { rule, value: coerced == null ? '' : String(coerced) };
}
