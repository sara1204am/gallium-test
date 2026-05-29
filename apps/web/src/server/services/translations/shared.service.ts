/**
 * Shared groups service — Phase 2.
 *
 * CRUD + member assignment. Assigning keys flips `isShared = true` on every
 * member row so the prototype's "SHARED" tag renders without an extra query.
 */
import type { RequestContext } from '@/server/http/context';
import { ConflictError, NotFoundError } from '@/server/http/errors';
import * as repo from '@/server/repositories/translations/shared.repo';

export interface UpsertGroupInput {
  name: string;
  description?: string | null;
}

export class SharedService {
  constructor(private ctx: RequestContext) {}

  listGroups() {
    return repo.listGroups(this.ctx.prisma);
  }

  async getGroup(id: string) {
    const g = await repo.getGroup(this.ctx.prisma, id);
    if (!g) throw new NotFoundError('group_not_found');
    return g;
  }

  async createGroup(input: UpsertGroupInput) {
    const existing = await repo.getByName(this.ctx.prisma, input.name);
    if (existing) throw new ConflictError('group_name_taken');
    return repo.createGroup(this.ctx.prisma, {
      name: input.name,
      description: input.description ?? null,
    });
  }

  async updateGroup(id: string, input: Partial<UpsertGroupInput>) {
    const existing = await repo.getGroup(this.ctx.prisma, id);
    if (!existing) throw new NotFoundError('group_not_found');
    if (input.name && input.name !== existing.name) {
      const taken = await repo.getByName(this.ctx.prisma, input.name);
      if (taken && taken.id !== id) throw new ConflictError('group_name_taken');
    }
    return repo.updateGroup(this.ctx.prisma, id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
    });
  }

  async deleteGroup(id: string) {
    const existing = await repo.getGroup(this.ctx.prisma, id);
    if (!existing) throw new NotFoundError('group_not_found');
    return this.ctx.prisma.$transaction(async (tx) => {
      // Detach members first so they don't disappear, just lose group membership.
      await repo.assignKeys(tx, null, existing.keys.map((k) => k.id));
      return repo.deleteGroup(tx, id);
    });
  }

  assignKeys(groupId: string | null, keyIds: string[]) {
    return repo.assignKeys(this.ctx.prisma, groupId, keyIds);
  }
}
