/**
 * Browser Preset service — thin delegation layer so route handlers do not
 * import the browser-preset repository directly (server-layer.md).
 */

import type { RequestContext } from '../http/context';
import {
  listPresets,
  createPreset,
  deletePreset,
} from '../repositories/browser-preset.repository';

export type { BrowserPresetRow } from '../repositories/browser-preset.repository';

export async function listPresetsService(
  ctx: RequestContext,
  userId: string,
  moduleId: string,
) {
  return listPresets(ctx.prisma, userId, moduleId);
}

export async function createPresetService(
  ctx: RequestContext,
  input: {
    userId: string;
    moduleId: string;
    name: string;
    filters: Record<string, unknown>;
    sort?: { field: string; dir: 'asc' | 'desc' };
    hiddenColumns: string[];
    isDefault: boolean;
  },
) {
  return createPreset(ctx.prisma, input);
}

export async function deletePresetService(
  ctx: RequestContext,
  id: string,
  userId: string,
): Promise<void> {
  await deletePreset(ctx.prisma, id, userId);
}
