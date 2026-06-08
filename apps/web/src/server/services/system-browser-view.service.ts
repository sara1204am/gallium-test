/**
 * System Browser View service — thin delegation so route handlers do not import
 * the repository directly (server-layer.md). Read-only (Spec B SV3/SV11).
 */

import type { RequestContext } from '../http/context';
import {
  listSystemViews,
  resolveSystemView,
} from '../repositories/system-browser-view.repository';

export type { SystemBrowserViewRow } from '../repositories/system-browser-view.repository';

export async function resolveSystemViewService(
  ctx: RequestContext,
  moduleId: string,
  role: string | null,
) {
  return resolveSystemView(ctx.prisma, moduleId, role);
}

export async function listSystemViewsService(ctx: RequestContext, moduleId: string) {
  return listSystemViews(ctx.prisma, moduleId);
}
