/**
 * Translation Keys service — Phase 2.
 *
 * Owns the create/update/delete workflow for `translation_key` + its values.
 * Rules enforced here (FR-10):
 *   - keyPath regex `/^[a-zA-Z0-9._-]+$/`
 *   - keyPath unique
 *   - code unique (auto-derived from keyPath unless explicitly provided)
 *   - base-language (en) value required to create OR update a key
 *   - every value mutation is saved as DRAFT
 *   - every mutation appends a `translation_change` row (audit log)
 *
 * The list method returns the shape the prototype `KeyTable` expects (see
 * ORCHESTRATION.md §4.4 KeysResponse). Status computed in-process via the
 * shared helper.
 */
import type { RequestContext } from '@/server/http/context';
import { BadRequestError, ConflictError, NotFoundError } from '@/server/http/errors';
import * as keysRepo from '@/server/repositories/translations/keys.repo';
import * as valuesRepo from '@/server/repositories/translations/values.repo';
import * as languagesRepo from '@/server/repositories/translations/languages.repo';
import * as historyRepo from '@/server/repositories/translations/history.repo';
import {
  KEY_PATH_REGEX,
  computeKeyStatus,
  keyPathToCode,
  namespaceOf,
  type KeyStatusLabel,
} from './_helpers';
import type { KeyStatusFilter } from '@/server/repositories/translations/keys.repo';

export interface KeyValuePayload {
  value: string;
  isAiGenerated?: boolean;
  aiConfidence?: number | null;
  aiModel?: string | null;
  needsReview?: boolean;
}

export interface UpsertKeyInput {
  keyPath: string;
  code?: string;
  description?: string | null;
  values: Record<string /* lang code */, KeyValuePayload>;
}

export interface UpdateKeyOptions {
  /**
   * Optimistic-lock token: the `updatedAt` the client last observed (ISO-8601
   * string or Date). When provided, the update aborts with a 409 if the row's
   * current `updatedAt` differs (concurrent edit). Omit for backward-compatible
   * last-write-wins behavior.
   */
  expectedUpdatedAt?: string | Date | null;
}

export interface ApiKeyValue {
  value: string;
  status: 'DRAFT' | 'PUBLISHED';
  isAiGenerated: boolean;
  aiConfidence: number | null;
  needsReview: boolean;
}

export interface ApiKey {
  id: string;
  keyPath: string;
  code: string;
  namespace: string;
  description: string | null;
  status: KeyStatusLabel;
  isOrphaned: boolean;
  values: Record<string, ApiKeyValue>;
}

export interface ListKeysParams {
  page?: number;
  pageSize?: number;
  search?: string;
  namespace?: string;
  status?: KeyStatusFilter;
  missingLang?: string;
  orphaned?: boolean;
  needsReview?: boolean;
  needsReviewLang?: string;
}

export interface ListKeysResponse {
  keys: ApiKey[];
  total: number;
  page: number;
  pageSize: number;
}

export class KeysService {
  constructor(private ctx: RequestContext) {}

  async list(params: ListKeysParams): Promise<ListKeysResponse> {
    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 25;
    const { rows, total } = await keysRepo.list(this.ctx.prisma, {
      page,
      pageSize,
      search: params.search,
      namespace: params.namespace,
      status: params.status,
      missingLang: params.missingLang,
      orphaned: params.orphaned,
      needsReview: params.needsReview,
      needsReviewLang: params.needsReviewLang,
    });
    const langCodes = (await languagesRepo.list(this.ctx.prisma))
      .filter((l) => l.isActive)
      .map((l) => l.code);
    const mapped = rows.map((row) => toApiKey(row, mapRowValues(row.values), langCodes));
    // Client-side `status` filter applies after we computed the label.
    const filtered =
      params.status && params.status !== 'all'
        ? mapped.filter((k) => k.status === params.status)
        : mapped;
    return { keys: filtered, total, page, pageSize };
  }

  async getById(id: string): Promise<ApiKey> {
    const row = await keysRepo.getById(this.ctx.prisma, id);
    if (!row) throw new NotFoundError('translation_key_not_found');
    const langCodes = (await languagesRepo.list(this.ctx.prisma))
      .filter((l) => l.isActive)
      .map((l) => l.code);
    return toApiKey(row, mapRowValues(row.values), langCodes);
  }

  async checkUnique(params: { keyPath?: string; code?: string; excludeId?: string }) {
    const result = { keyPathTaken: false, codeTaken: false };
    if (params.keyPath) {
      const found = await keysRepo.getByKeyPath(this.ctx.prisma, params.keyPath);
      result.keyPathTaken = Boolean(found && found.id !== params.excludeId);
    }
    if (params.code) {
      const found = await keysRepo.getByCode(this.ctx.prisma, params.code);
      result.codeTaken = Boolean(found && found.id !== params.excludeId);
    }
    return result;
  }

  async create(input: UpsertKeyInput): Promise<ApiKey> {
    this.assertKeyPathValid(input.keyPath);
    const code = input.code?.trim() || keyPathToCode(input.keyPath);
    await this.assertUnique(input.keyPath, code);
    await this.assertBaseValuePresent(input.values);

    const userId = this.ctx.user?.id ?? 'system';
    const langs = await languagesRepo.list(this.ctx.prisma);
    const langByCode = new Map(langs.map((l) => [l.code, l]));

    return this.ctx.prisma.$transaction(async (tx) => {
      const created = await keysRepo.create(tx, {
        keyPath: input.keyPath,
        code,
        description: input.description ?? null,
        isOrphaned: false,
      });
      for (const [code, payload] of Object.entries(input.values)) {
        const lang = langByCode.get(code);
        if (!lang) continue; // Silently ignore unknown lang codes.
        await valuesRepo.upsert(tx, created.id, lang.id, {
          value: payload.value,
          status: 'DRAFT',
          isAiGenerated: payload.isAiGenerated ?? false,
          aiConfidence: payload.aiConfidence ?? null,
          aiModel: payload.aiModel ?? null,
          needsReview: payload.needsReview ?? false,
        });
        await historyRepo.create(tx, {
          keyId: created.id,
          languageId: lang.id,
          previousValue: null,
          newValue: payload.value,
          changedBy: userId,
          changeType: 'CREATE',
        });
      }
      // Top-level CREATE row (no language) so the EditPanel history tab can
      // show a single "key created" entry above the per-language rows.
      await historyRepo.create(tx, {
        keyId: created.id,
        languageId: null,
        previousValue: null,
        newValue: input.keyPath,
        changedBy: userId,
        changeType: 'CREATE',
        metadata: { code },
      });
      return this.getByIdTx(tx, created.id, langs);
    });
  }

  async update(
    id: string,
    input: Partial<UpsertKeyInput>,
    options: UpdateKeyOptions = {},
  ): Promise<ApiKey> {
    const existing = await keysRepo.getById(this.ctx.prisma, id);
    if (!existing) throw new NotFoundError('translation_key_not_found');

    if (input.keyPath !== undefined && input.keyPath !== existing.keyPath) {
      this.assertKeyPathValid(input.keyPath);
      const taken = await keysRepo.getByKeyPath(this.ctx.prisma, input.keyPath);
      if (taken && taken.id !== id) throw new ConflictError('keypath_taken');
    }
    if (input.code !== undefined && input.code !== existing.code) {
      const taken = await keysRepo.getByCode(this.ctx.prisma, input.code);
      if (taken && taken.id !== id) throw new ConflictError('code_taken');
    }

    const userId = this.ctx.user?.id ?? 'system';
    const langs = await languagesRepo.list(this.ctx.prisma);
    const langByCode = new Map(langs.map((l) => [l.code, l]));

    if (input.values) await this.assertBaseValuePresent(input.values);

    return this.ctx.prisma.$transaction(async (tx) => {
      // Optimistic lock: re-read inside the transaction and compare the
      // `updatedAt` the client last saw. Rejects concurrent edits with a 409.
      if (options.expectedUpdatedAt != null) {
        const current = await tx.translation_key.findUnique({
          where: { id },
          select: { updatedAt: true },
        });
        if (!current) throw new NotFoundError('translation_key_not_found');
        const expected = new Date(options.expectedUpdatedAt).getTime();
        if (Number.isNaN(expected) || current.updatedAt.getTime() !== expected) {
          throw new ConflictError('stale_update');
        }
      }
      const updateData: Parameters<typeof keysRepo.update>[2] = {};
      if (input.keyPath !== undefined) updateData.keyPath = input.keyPath;
      if (input.code !== undefined) updateData.code = input.code;
      if (input.description !== undefined) updateData.description = input.description;
      if (Object.keys(updateData).length > 0) {
        await keysRepo.update(tx, id, updateData);
      }
      if (input.values) {
        for (const [code, payload] of Object.entries(input.values)) {
          const lang = langByCode.get(code);
          if (!lang) continue;
          const prior = await valuesRepo.getByKeyAndLang(tx, id, lang.id);
          if (prior && prior.value === payload.value) continue; // No-op
          await valuesRepo.upsert(tx, id, lang.id, {
            value: payload.value,
            status: 'DRAFT',
            isAiGenerated: payload.isAiGenerated ?? prior?.isAiGenerated ?? false,
            aiConfidence: payload.aiConfidence ?? prior?.aiConfidence ?? null,
            aiModel: payload.aiModel ?? prior?.aiModel ?? null,
            needsReview: payload.needsReview ?? prior?.needsReview ?? false,
          });
          await historyRepo.create(tx, {
            keyId: id,
            languageId: lang.id,
            previousValue: prior?.value ?? null,
            newValue: payload.value,
            changedBy: userId,
            changeType: prior ? 'UPDATE' : 'CREATE',
          });
        }
      }
      return this.getByIdTx(tx, id, langs);
    });
  }

  async delete(id: string): Promise<void> {
    const existing = await keysRepo.getById(this.ctx.prisma, id);
    if (!existing) throw new NotFoundError('translation_key_not_found');
    const userId = this.ctx.user?.id ?? 'system';
    await this.ctx.prisma.$transaction(async (tx) => {
      // Record a DELETE row first (cascade removes the values + their history
      // links would lose context otherwise).
      await historyRepo.create(tx, {
        keyId: id,
        languageId: null,
        previousValue: existing.keyPath,
        newValue: null,
        changedBy: userId,
        changeType: 'DELETE',
        metadata: { code: existing.code },
      });
      await keysRepo.remove(tx, id);
    });
  }

  async bulkDelete(ids: string[]): Promise<{ deleted: number }> {
    if (ids.length === 0) return { deleted: 0 };
    const userId = this.ctx.user?.id ?? 'system';
    const found = await this.ctx.prisma.translation_key.findMany({
      where: { id: { in: ids } },
      select: { id: true, keyPath: true, code: true },
    });
    await this.ctx.prisma.$transaction(async (tx) => {
      for (const k of found) {
        await historyRepo.create(tx, {
          keyId: k.id,
          languageId: null,
          previousValue: k.keyPath,
          newValue: null,
          changedBy: userId,
          changeType: 'DELETE',
          metadata: { code: k.code },
        });
      }
      await keysRepo.removeMany(
        tx,
        found.map((k) => k.id),
      );
    });
    return { deleted: found.length };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private assertKeyPathValid(keyPath: string): void {
    if (!KEY_PATH_REGEX.test(keyPath)) {
      throw new BadRequestError('keypath_invalid');
    }
  }

  private async assertUnique(keyPath: string, code: string): Promise<void> {
    const [byPath, byCode] = await Promise.all([
      keysRepo.getByKeyPath(this.ctx.prisma, keyPath),
      keysRepo.getByCode(this.ctx.prisma, code),
    ]);
    if (byPath) throw new ConflictError('keypath_taken');
    if (byCode) throw new ConflictError('code_taken');
  }

  private async assertBaseValuePresent(values: Record<string, KeyValuePayload>): Promise<void> {
    const baseLang = await this.ctx.prisma.translation_language.findFirst({
      where: { isBase: true },
    });
    if (!baseLang) return; // No base lang configured — skip the check.
    const v = values[baseLang.code];
    if (!v?.value || v.value.trim().length === 0) {
      throw new BadRequestError('base_value_required');
    }
  }

  private async getByIdTx(
    tx: Parameters<typeof keysRepo.getById>[0],
    id: string,
    langs: Awaited<ReturnType<typeof languagesRepo.list>>,
  ): Promise<ApiKey> {
    const row = await keysRepo.getById(tx, id);
    if (!row) throw new NotFoundError('translation_key_not_found');
    return toApiKey(
      row,
      mapRowValues(row.values),
      langs.filter((l) => l.isActive).map((l) => l.code),
    );
  }
}

/** Internal shape `toApiKey` consumes for each value. */
interface MappedValue {
  value: string;
  status: 'DRAFT' | 'PUBLISHED';
  isAiGenerated: boolean;
  aiConfidence: number | null;
  needsReview: boolean;
  languageCode: string;
}

/**
 * Flatten a Prisma `translation_value[]` row (with its `language` relation)
 * into the value shape `toApiKey` expects. Single source for `list`,
 * `getById`, and `getByIdTx`.
 */
function mapRowValues(
  values: Array<{
    value: string;
    status: 'DRAFT' | 'PUBLISHED';
    isAiGenerated: boolean;
    aiConfidence: number | null;
    needsReview: boolean;
    language: { code: string };
  }>,
): MappedValue[] {
  return values.map((v) => ({
    value: v.value,
    status: v.status,
    isAiGenerated: v.isAiGenerated,
    aiConfidence: v.aiConfidence,
    needsReview: v.needsReview,
    languageCode: v.language.code,
  }));
}

function toApiKey(
  row: {
    id: string;
    keyPath: string;
    code: string;
    description: string | null;
    isOrphaned: boolean;
  },
  values: Array<{
    value: string;
    status: 'DRAFT' | 'PUBLISHED';
    isAiGenerated: boolean;
    aiConfidence: number | null;
    needsReview: boolean;
    languageCode: string;
  }>,
  activeLangCodes: string[],
): ApiKey {
  const valuesMap: Record<string, ApiKeyValue> = {};
  for (const v of values) {
    valuesMap[v.languageCode] = {
      value: v.value,
      status: v.status,
      isAiGenerated: v.isAiGenerated,
      aiConfidence: v.aiConfidence,
      needsReview: v.needsReview,
    };
  }
  return {
    id: row.id,
    keyPath: row.keyPath,
    code: row.code,
    namespace: namespaceOf(row.keyPath),
    description: row.description,
    status: computeKeyStatus(values, activeLangCodes, row.isOrphaned),
    isOrphaned: row.isOrphaned,
    values: valuesMap,
  };
}
