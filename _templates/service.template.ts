// Template: Service class
// Save to: apps/web/src/server/services/{{name}}.service.ts

import type { RequestContext } from '@/server/http/context';
import { NotFoundError, ConflictError } from '@/server/http/errors';
import * as repo from '@/server/repositories/{{name}}.repository';

export class {{Name}}Service {
  constructor(private ctx: RequestContext) {}

  async getPaginated(params: { page: number; take: number; search?: string }) {
    const { page, take, search } = params;
    const skip = (page - 1) * take;
    const [items, total] = await Promise.all([
      repo.findMany(this.ctx.prisma, { skip, take, search }),
      repo.count(this.ctx.prisma, { search }),
    ]);
    return { items, total, page, take };
  }

  async getById(id: string) {
    const found = await repo.findById(this.ctx.prisma, id);
    if (!found) throw new NotFoundError('{{name}}_not_found');
    return found;
  }

  async create(data: unknown) {
    // TODO: business logic + ACL check
    return repo.create(this.ctx.prisma, data as never);
  }

  async update(id: string, data: unknown) {
    await this.getById(id); // ensure exists
    return repo.update(this.ctx.prisma, id, data as never);
  }

  async softDelete(id: string) {
    await this.getById(id);
    return repo.softDelete(this.ctx.prisma, id);
  }
}
