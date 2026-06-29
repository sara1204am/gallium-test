import type { RequestContext } from '../http/context';
import { listAiSettings } from '../repositories/office-ai-settings.repository';

export type CapabilityVisibility = 'hidden' | 'disabled-message';

export interface CapabilityState {
  enabled: boolean;
  visibility: CapabilityVisibility;
}

export type CapabilityMap = Record<string, CapabilityState>;

/**
 * Resolve the office id used to scope AI capability overrides.
 *
 * Users may belong to several offices (`ctx.user.officeIds`). For capability
 * resolution we scope to the user's primary (first) office; if the user has no
 * office we fall back to `null` (global-only settings).
 */
function resolveOfficeId(ctx: RequestContext): string | null {
  return ctx.user?.officeIds[0] ?? null;
}

/**
 * Merge global capability defaults with the current user's office overrides.
 *
 * The merge math (a global `defaultEnabled === false` blocks office overrides;
 * when the global default is true the office override wins, else the default)
 * lives in `listAiSettings` and is reused here so the rule is defined once.
 */
export async function getAICapabilities(ctx: RequestContext): Promise<CapabilityMap> {
  const officeId = resolveOfficeId(ctx);
  const settings = await listAiSettings(ctx.prisma, officeId);
  const map: CapabilityMap = {};
  for (const setting of settings) {
    map[setting.key] = {
      enabled: setting.enabled,
      visibility: setting.visibility as CapabilityVisibility,
    };
  }
  return map;
}

export async function isCapabilityEnabled(ctx: RequestContext, key: string): Promise<boolean> {
  const officeId = resolveOfficeId(ctx);
  const settings = await listAiSettings(ctx.prisma, officeId);
  return settings.find((setting) => setting.key === key)?.enabled ?? false;
}
