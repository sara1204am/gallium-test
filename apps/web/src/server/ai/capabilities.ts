import type { RequestContext } from '../http/context';
import { findAllCapabilities, findCapabilityByKey } from '../repositories/ai-capability.repository';

export type CapabilityVisibility = 'hidden' | 'disabled-message';

export interface CapabilityState {
  enabled: boolean;
  visibility: CapabilityVisibility;
}

export type CapabilityMap = Record<string, CapabilityState>;

export async function getAICapabilities(ctx: RequestContext): Promise<CapabilityMap> {
  const rows = await findAllCapabilities(ctx.prisma);
  const map: CapabilityMap = {};
  for (const row of rows) {
    map[row.key] = {
      enabled: row.defaultEnabled,
      visibility: row.visibility as CapabilityVisibility,
    };
  }
  return map;
}

export async function isCapabilityEnabled(ctx: RequestContext, key: string): Promise<boolean> {
  const row = await findCapabilityByKey(ctx.prisma, key);
  return row?.defaultEnabled ?? false;
}
