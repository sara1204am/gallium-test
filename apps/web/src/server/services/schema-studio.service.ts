// Schema Studio service — dev-only schema-evolution surface.
// Lifecycle: createDraft (AI NL → diff JSON) → applyDraft (write migration +
// append to schema.prisma) → optional undoDraft (delete migration + revert
// schema.prisma append). All filesystem operations are gated on NODE_ENV.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { RequestContext } from '../http/context';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} from '../http/errors';
import { env } from '../env';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import {
  schemaDiffSchema,
  isDestructive,
  type SchemaDiff,
} from '../schema-studio/diff-types';
import {
  emitSchemaAppend,
  emitMigrationSql,
  invertDiff,
  migrationTimestamp,
  migrationFolderName,
} from '../schema-studio/diff-apply';
import * as diffPrompt from '../ai/prompts/schema-studio-diff';
import * as seedPrompt from '../ai/prompts/schema-studio-seed';
import type {
  CreateDraftInput,
  ApplyDraftInput,
  SeedRowsInput,
} from '../http/schemas/schema-studio';

// ─── dev gate ────────────────────────────────────────────────────────────────

function assertDev(): void {
  if (env.NODE_ENV !== 'development') {
    throw new ForbiddenError('schema_studio_dev_only');
  }
}

const PRISMA_SCHEMA_PATH = path.resolve(process.cwd(), 'prisma', 'schema.prisma');
const MIGRATIONS_DIR = path.resolve(process.cwd(), 'prisma', 'migrations');
const STUDIO_MARK_BEGIN = (id: string) => `// >>> schema-studio:${id} BEGIN — DO NOT EDIT BY HAND`;
const STUDIO_MARK_END = (id: string) => `// <<< schema-studio:${id} END`;

// ─── helpers ─────────────────────────────────────────────────────────────────

function tryExtractJson(text: string): unknown | null {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fence?.[1] ?? trimmed).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function readExistingModels(): Promise<{ name: string; fieldCount: number }[]> {
  try {
    const text = await fs.readFile(PRISMA_SCHEMA_PATH, 'utf8');
    const out: { name: string; fieldCount: number }[] = [];
    const re = /^model\s+(\w+)\s*\{([^}]*)\}/gm;
    let m: RegExpExecArray | null = re.exec(text);
    while (m) {
      const body = m[2] ?? '';
      const fieldCount = body.split('\n').filter((l) => /^\s+\w/.test(l) && !/^\s+@@/.test(l)).length;
      out.push({ name: m[1] ?? '', fieldCount });
      m = re.exec(text);
    }
    return out;
  } catch {
    return [];
  }
}

// ─── public API ──────────────────────────────────────────────────────────────

export async function listDrafts(ctx: RequestContext, roles: string[]) {
  assertDev();
  if (!(await aclEnforce(roles, 'admin:*', 'read'))) throw new ForbiddenError('forbidden');
  return ctx.prisma.form_schema_draft.findMany({
    select: {
      id: true,
      name: true,
      description: true,
      status: true,
      migrationName: true,
      appliedAt: true,
      revertedAt: true,
      createdAt: true,
      createdBy: true,
      error: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
}

export async function getDraft(ctx: RequestContext, roles: string[], id: string) {
  assertDev();
  if (!(await aclEnforce(roles, 'admin:*', 'read'))) throw new ForbiddenError('forbidden');
  const row = await ctx.prisma.form_schema_draft.findUnique({ where: { id } });
  if (!row) throw new NotFoundError('draft_not_found');
  return row;
}

export async function createDraft(
  ctx: RequestContext,
  roles: string[],
  input: CreateDraftInput,
) {
  assertDev();
  if (!(await aclEnforce(roles, 'admin:*', 'write'))) throw new ForbiddenError('forbidden');
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) throw new ForbiddenError('ai_read_denied');

  const existingModels = await readExistingModels();
  const t0 = Date.now();
  const completion = await llm().complete({
    system: diffPrompt.systemPrompt,
    user: diffPrompt.userPrompt({ nlPrompt: input.nlPrompt, existingModels }),
    json: true,
    maxTokens: 2000,
  });
  const parsed = tryExtractJson(completion.text);
  const validated = schemaDiffSchema.safeParse(parsed);
  if (!validated.success) {
    throw new BadRequestError('ai_invalid_diff');
  }

  const diff = validated.data;
  // biome-ignore lint/style/noNonNullAssertion: route handler injects user
  const userId = ctx.user!.id;
  const created = await ctx.prisma.form_schema_draft.create({
    data: {
      name: input.name,
      description: input.description,
      nlPrompt: input.nlPrompt,
      diffJson: diff as object,
      status: 'pending',
      createdBy: userId,
      updatedAt: Date.now(),
    },
  });

  ctx.logger.info(
    { feature: 'schema-studio', draftId: created.id, durMs: Date.now() - t0, ops: diff.ops.length, destructive: isDestructive(diff) },
    'schema-studio: draft created',
  );

  return { ...created, destructive: isDestructive(diff) };
}

export async function applyDraft(
  ctx: RequestContext,
  roles: string[],
  id: string,
  input: ApplyDraftInput,
) {
  assertDev();
  if (!(await aclEnforce(roles, 'admin:*', 'write'))) throw new ForbiddenError('forbidden');

  const draft = await ctx.prisma.form_schema_draft.findUnique({ where: { id } });
  if (!draft) throw new NotFoundError('draft_not_found');
  if (draft.status !== 'pending') throw new ConflictError(`already_${draft.status}`);

  const diffParse = schemaDiffSchema.safeParse(draft.diffJson);
  if (!diffParse.success) throw new BadRequestError('draft_diff_corrupt');
  const diff = diffParse.data;

  if (isDestructive(diff) && !input.destructiveOk) {
    throw new ForbiddenError('destructive_change_requires_confirmation');
  }

  const schemaAppend = emitSchemaAppend(diff);
  const migrationSql = emitMigrationSql(diff);
  const ts = migrationTimestamp();
  const folderName = migrationFolderName(ts, draft.name);
  const migrationPath = path.join(MIGRATIONS_DIR, folderName, 'migration.sql');

  if (input.dryRun) {
    return {
      dryRun: true,
      migrationPath,
      migrationSql,
      schemaAppend,
      destructive: isDestructive(diff),
    };
  }

  // Filesystem writes — guarded by NODE_ENV check at top + the route guard.
  try {
    await fs.mkdir(path.dirname(migrationPath), { recursive: true });
    await fs.writeFile(migrationPath, migrationSql, 'utf8');

    if (schemaAppend.trim().length > 0) {
      const current = await fs.readFile(PRISMA_SCHEMA_PATH, 'utf8');
      const appendBlock = `\n\n${STUDIO_MARK_BEGIN(draft.id)}\n${schemaAppend}\n${STUDIO_MARK_END(draft.id)}\n`;
      await fs.writeFile(PRISMA_SCHEMA_PATH, current + appendBlock, 'utf8');
    }
  } catch (err) {
    await ctx.prisma.form_schema_draft.update({
      where: { id },
      data: {
        status: 'failed',
        error: (err as Error).message,
        updatedAt: Date.now(),
      },
    });
    throw new BadRequestError(`apply_failed: ${(err as Error).message}`);
  }

  const updated = await ctx.prisma.form_schema_draft.update({
    where: { id },
    data: {
      status: 'applied',
      migrationName: folderName,
      appliedAt: new Date(),
      error: null,
      updatedAt: Date.now(),
    },
  });

  ctx.logger.info(
    { feature: 'schema-studio', draftId: id, migration: folderName },
    'schema-studio: draft applied',
  );

  return {
    dryRun: false,
    migrationPath,
    migrationName: folderName,
    schemaAppend,
    draft: updated,
    note: 'Run `pnpm prisma migrate dev` to apply the migration to the database.',
  };
}

export async function undoDraft(
  ctx: RequestContext,
  roles: string[],
  id: string,
) {
  assertDev();
  if (!(await aclEnforce(roles, 'admin:*', 'write'))) throw new ForbiddenError('forbidden');

  const draft = await ctx.prisma.form_schema_draft.findUnique({ where: { id } });
  if (!draft) throw new NotFoundError('draft_not_found');
  if (draft.status !== 'applied') throw new ConflictError('only_applied_drafts_can_be_undone');

  const diffParse = schemaDiffSchema.safeParse(draft.diffJson);
  if (!diffParse.success) throw new BadRequestError('draft_diff_corrupt');
  const diff: SchemaDiff = diffParse.data;

  let inverse: SchemaDiff;
  try {
    inverse = invertDiff(diff);
  } catch (e) {
    throw new BadRequestError(`cannot_invert: ${(e as Error).message}`);
  }

  // Remove the migration directory if it exists.
  if (draft.migrationName) {
    try {
      await fs.rm(path.join(MIGRATIONS_DIR, draft.migrationName), { recursive: true, force: true });
    } catch (err) {
      ctx.logger.warn({ err }, 'schema-studio: migration dir removal failed');
    }
  }

  // Splice out the marked block in schema.prisma.
  try {
    const current = await fs.readFile(PRISMA_SCHEMA_PATH, 'utf8');
    const beginIdx = current.indexOf(STUDIO_MARK_BEGIN(draft.id));
    const endMark = STUDIO_MARK_END(draft.id);
    const endIdx = current.indexOf(endMark);
    if (beginIdx !== -1 && endIdx !== -1 && endIdx > beginIdx) {
      const next = current.slice(0, beginIdx).trimEnd() + '\n' + current.slice(endIdx + endMark.length).trimStart();
      await fs.writeFile(PRISMA_SCHEMA_PATH, next, 'utf8');
    }
  } catch (err) {
    ctx.logger.warn({ err }, 'schema-studio: schema.prisma revert failed');
  }

  // Emit the rollback SQL for the dev to apply manually if needed.
  const rollbackSql = emitMigrationSql(inverse);

  const updated = await ctx.prisma.form_schema_draft.update({
    where: { id },
    data: {
      status: 'reverted',
      revertedAt: new Date(),
      updatedAt: Date.now(),
    },
  });

  return {
    draft: updated,
    rollbackSql,
    note: 'Files reverted. Apply rollbackSql manually to the dev DB if the original migration ran.',
  };
}

export async function suggestSeedRows(
  ctx: RequestContext,
  roles: string[],
  id: string,
  input: SeedRowsInput,
) {
  assertDev();
  if (!(await aclEnforce(roles, 'admin:*', 'read'))) throw new ForbiddenError('forbidden');
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) throw new ForbiddenError('ai_read_denied');

  const draft = await ctx.prisma.form_schema_draft.findUnique({ where: { id } });
  if (!draft) throw new NotFoundError('draft_not_found');

  const diffParse = schemaDiffSchema.safeParse(draft.diffJson);
  if (!diffParse.success) throw new BadRequestError('draft_diff_corrupt');

  const target = diffParse.data.ops.find((op) => op.kind === 'addModel' && op.name === input.modelName);
  if (!target || target.kind !== 'addModel') throw new NotFoundError('model_not_in_diff');

  const completion = await llm().complete({
    system: seedPrompt.systemPrompt,
    user: seedPrompt.userPrompt({
      modelName: input.modelName,
      fields: target.fields.map((f) => ({ name: f.name, type: f.type, optional: f.optional ?? false })),
      hint: input.hint,
    }),
    json: true,
    maxTokens: 1200,
  });
  const parsed = tryExtractJson(completion.text);
  const validated = seedPrompt.responseSchema.safeParse(parsed);
  if (!validated.success) throw new BadRequestError('ai_invalid_seed');

  return validated.data;
}
