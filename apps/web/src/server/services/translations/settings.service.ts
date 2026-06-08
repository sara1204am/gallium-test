/**
 * Settings service — Phase 2.
 */
import type { RequestContext } from '@/server/http/context';
import { NotFoundError } from '@/server/http/errors';
import * as repo from '@/server/repositories/translations/settings.repo';

export interface UpdateSettingsInput {
  appContext?: string | null;
  aiModel?: string;
  appPreviewUrl?: string | null;
  previewQueryParam?: string;
}

export class SettingsService {
  constructor(private ctx: RequestContext) {}

  async get() {
    const row = await repo.get(this.ctx.prisma);
    if (!row) throw new NotFoundError('settings_not_found');
    return row;
  }

  update(input: UpdateSettingsInput) {
    return repo.update(this.ctx.prisma, {
      ...(input.appContext !== undefined ? { appContext: input.appContext } : {}),
      ...(input.aiModel !== undefined ? { aiModel: input.aiModel } : {}),
      ...(input.appPreviewUrl !== undefined ? { appPreviewUrl: input.appPreviewUrl } : {}),
      ...(input.previewQueryParam !== undefined ? { previewQueryParam: input.previewQueryParam } : {}),
    });
  }
}
