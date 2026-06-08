/**
 * Languages service — Phase 2.
 *
 * `add()` bulk-creates one empty DRAFT value per existing key (so the new
 * language joins the editor as "missing everywhere") — wrapped in a
 * transaction. `remove()` guards against deleting a language that still has
 * non-empty values: returns the count via a typed error.
 */
import type { RequestContext } from '@/server/http/context';
import { BadRequestError, ConflictError, NotFoundError } from '@/server/http/errors';
import * as repo from '@/server/repositories/translations/languages.repo';

export interface AddLanguageInput {
  code: string;
  name: string;
  flag?: string | null;
  isActive?: boolean;
}

export class LanguagesService {
  constructor(private ctx: RequestContext) {}

  list() {
    return repo.list(this.ctx.prisma);
  }

  coverageByLanguage() {
    return repo.coverageByLanguage(this.ctx.prisma);
  }

  coverageByNamespace() {
    return repo.coverageByNamespace(this.ctx.prisma);
  }

  async add(input: AddLanguageInput) {
    const existing = await repo.getByCode(this.ctx.prisma, input.code);
    if (existing) throw new ConflictError('language_code_taken');
    return this.ctx.prisma.$transaction(async (tx) => {
      const created = await repo.create(tx, {
        code: input.code,
        name: input.name,
        flag: input.flag ?? null,
        isActive: input.isActive ?? true,
        isBase: false,
      });
      // Bulk-create an empty DRAFT row for every existing key so the new
      // language shows up in the editor immediately at 0% coverage.
      const keys = await tx.translation_key.findMany({ select: { id: true } });
      if (keys.length > 0) {
        await tx.translation_value.createMany({
          data: keys.map((k) => ({
            keyId: k.id,
            languageId: created.id,
            value: '',
            status: 'DRAFT' as const,
            isAiGenerated: false,
            needsReview: false,
          })),
          skipDuplicates: true,
        });
      }
      return created;
    });
  }

  async setActive(id: string, isActive: boolean) {
    const lang = await repo.getById(this.ctx.prisma, id);
    if (!lang) throw new NotFoundError('language_not_found');
    if (lang.isBase && !isActive) {
      throw new BadRequestError('cannot_deactivate_base_language');
    }
    return repo.update(this.ctx.prisma, id, { isActive });
  }

  async remove(id: string) {
    const lang = await repo.getById(this.ctx.prisma, id);
    if (!lang) throw new NotFoundError('language_not_found');
    if (lang.isBase) throw new BadRequestError('cannot_delete_base_language');
    const valueCount = await repo.countValuesForLanguage(this.ctx.prisma, id);
    if (valueCount > 0) {
      throw new BadRequestError('language_has_values');
    }
    return this.ctx.prisma.$transaction(async (tx) => {
      // Delete the empty value rows first so the FK doesn't block.
      await tx.translation_value.deleteMany({ where: { languageId: id } });
      return repo.remove(tx, id);
    });
  }
}
