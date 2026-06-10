/**
 * History service — Phase 2.
 *
 * Read-only listing for `/admin/translations/history` + `EditPanel` history
 * tab, plus the `revert()` flow which writes a new value update + REVERT
 * row pointing at the source change.
 */
import type { ChangeType } from '@prisma/client';
import type { RequestContext } from '@/server/http/context';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import * as repo from '@/server/repositories/translations/history.repo';
import * as valuesRepo from '@/server/repositories/translations/values.repo';

export interface ListHistoryFilters {
  page?: number;
  pageSize?: number;
  keyId?: string;
  languageCode?: string;
  changeType?: ChangeType;
  dateFrom?: string; // ISO
  dateTo?: string;
}

export class HistoryService {
  constructor(private ctx: RequestContext) {}

  async list(filters: ListHistoryFilters) {
    let languageId: string | undefined;
    if (filters.languageCode) {
      const lang = await this.ctx.prisma.translation_language.findUnique({
        where: { code: filters.languageCode },
      });
      languageId = lang?.id;
    }
    const { rows, total } = await repo.list(this.ctx.prisma, {
      page: filters.page ?? 1,
      pageSize: filters.pageSize ?? 50,
      keyId: filters.keyId,
      languageId,
      changeType: filters.changeType,
      dateFrom: filters.dateFrom ? new Date(filters.dateFrom) : undefined,
      dateTo: filters.dateTo ? new Date(filters.dateTo) : undefined,
    });
    return {
      rows: rows.map((r) => ({
        id: r.id,
        date: r.createdAt,
        keyId: r.keyId,
        keyPath: r.key?.keyPath ?? null,
        language: r.language?.name ?? null,
        languageCode: r.language?.code ?? null,
        previousValue: r.previousValue,
        newValue: r.newValue,
        changedBy: r.changedBy,
        changeType: r.changeType,
        versionId: r.versionId,
      })),
      total,
      page: filters.page ?? 1,
      pageSize: filters.pageSize ?? 50,
    };
  }

  async byKey(keyId: string) {
    const rows = await repo.getByKey(this.ctx.prisma, keyId);
    return rows.map((r) => ({
      id: r.id,
      date: r.createdAt,
      languageCode: r.language?.code ?? null,
      languageName: r.language?.name ?? null,
      previousValue: r.previousValue,
      newValue: r.newValue,
      changedBy: r.changedBy,
      changeType: r.changeType,
    }));
  }

  /**
   * Revert a single value to the `previousValue` of the given change row.
   * The new write is itself a DRAFT (so the user can review before publishing)
   * and a REVERT change row is appended pointing at the source.
   */
  async revert(historyId: string) {
    const src = await repo.getById(this.ctx.prisma, historyId);
    if (!src) throw new NotFoundError('history_not_found');
    // Global events (PUBLISH/RESTORE) have no languageId and no keyId — they
    // are not value-level changes and cannot be reverted per-value.
    if (!src.languageId || !src.keyId) throw new BadRequestError('history_not_value_change');
    const keyId = src.keyId;
    const userId = this.ctx.user?.id ?? 'system';
    const restoreTo = src.previousValue ?? '';
    return this.ctx.prisma.$transaction(async (tx) => {
      const prior = await valuesRepo.getByKeyAndLang(tx, keyId, src.languageId as string);
      await valuesRepo.upsert(tx, keyId, src.languageId as string, {
        value: restoreTo,
        status: 'DRAFT',
      });
      return repo.create(tx, {
        keyId,
        languageId: src.languageId,
        previousValue: prior?.value ?? null,
        newValue: restoreTo,
        changedBy: userId,
        changeType: 'REVERT',
        metadata: { revertedFrom: src.id },
      });
    });
  }
}
