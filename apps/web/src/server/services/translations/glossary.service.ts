/**
 * Glossary service — Phase 4.
 *
 * Maps Prisma glossary rows to DTOs the client UI consumes (the
 * `[lang code] → value` shape used by `GlossaryTable`).
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { RequestContext } from '@/server/http/context';
import { ConflictError, NotFoundError } from '@/server/http/errors';
import * as repo from '@/server/repositories/translations/glossary.repo';

export interface GlossaryEntryDTO {
  id: string;
  term: string;
  description: string | null;
  isMandatory: boolean;
  translations: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertGlossaryInput {
  /** Required on `create`; optional on `update` (omit to keep the existing value). */
  term?: string;
  description?: string | null;
  isMandatory?: boolean;
  translations?: Record<string, string>;
}

interface RawEntry {
  id: string;
  term: string;
  description: string | null;
  isMandatory: boolean;
  createdAt: Date;
  updatedAt: Date;
  translations: Array<{
    value: string;
    language: { code: string };
  }>;
}

function toDto(row: RawEntry): GlossaryEntryDTO {
  const map: Record<string, string> = {};
  for (const t of row.translations) {
    map[t.language.code] = t.value;
  }
  return {
    id: row.id,
    term: row.term,
    description: row.description,
    isMandatory: row.isMandatory,
    translations: map,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class GlossaryService {
  constructor(private ctx: RequestContext) {}

  async list(): Promise<GlossaryEntryDTO[]> {
    const rows = await repo.listEntries(this.ctx.prisma);
    return rows.map((r) => toDto(r as unknown as RawEntry));
  }

  async get(id: string): Promise<GlossaryEntryDTO> {
    const row = await repo.getEntry(this.ctx.prisma, id);
    if (!row) throw new NotFoundError('glossary_entry_not_found');
    return toDto(row as unknown as RawEntry);
  }

  async create(input: UpsertGlossaryInput): Promise<GlossaryEntryDTO> {
    const term = input.term;
    if (!term) throw new ConflictError('glossary_term_required');
    const dup = await repo.findByTerm(this.ctx.prisma, term);
    if (dup) throw new ConflictError('glossary_term_exists');
    const id = randomUUID();
    await repo.createEntry(this.ctx.prisma, {
      id,
      term,
      description: input.description ?? null,
      isMandatory: input.isMandatory ?? false,
    });
    if (input.translations) {
      await this.replaceTranslations(id, input.translations);
    }
    return this.get(id);
  }

  async update(id: string, input: UpsertGlossaryInput): Promise<GlossaryEntryDTO> {
    const existing = await repo.getEntry(this.ctx.prisma, id);
    if (!existing) throw new NotFoundError('glossary_entry_not_found');
    if (input.term && input.term !== existing.term) {
      const dup = await repo.findByTerm(this.ctx.prisma, input.term);
      if (dup) throw new ConflictError('glossary_term_exists');
    }
    await repo.updateEntry(this.ctx.prisma, id, {
      term: input.term,
      description: input.description,
      isMandatory: input.isMandatory,
    });
    if (input.translations) {
      await this.replaceTranslations(id, input.translations);
    }
    return this.get(id);
  }

  async delete(id: string): Promise<void> {
    const existing = await repo.getEntry(this.ctx.prisma, id);
    if (!existing) throw new NotFoundError('glossary_entry_not_found');
    await repo.deleteEntry(this.ctx.prisma, id);
  }

  private async replaceTranslations(
    entryId: string,
    translations: Record<string, string>,
  ): Promise<void> {
    const langs = await this.ctx.prisma.translation_language.findMany({
      where: { isActive: true },
    });
    const byCode = new Map(langs.map((l) => [l.code, l.id]));
    const rows: Array<{ languageId: string; value: string }> = [];
    for (const [code, value] of Object.entries(translations)) {
      const id = byCode.get(code);
      if (!id) continue;
      const trimmed = (value ?? '').trim();
      if (!trimmed) continue;
      rows.push({ languageId: id, value: trimmed });
    }
    await repo.replaceTranslations(this.ctx.prisma, entryId, rows);
  }
}
