// Forge Stage 2 — generate tests.
//
// Pure-function contract — same input, same output. We focus on:
//   - Every field type produces a sensible SQL column type.
//   - Sample values used by the seed are FK-free (no relation lookups).
//   - All 7 locales get a messages patch, non-en locales have [TODO] markers.
//   - PR body always includes the AI-confidence number + ADR-025 mention
//     (the no-auto-merge guardrail).
import { describe, expect, it } from 'vitest';
import { generate } from './generate';
import type { ForgeExtraction } from './types';

const fullExtraction: ForgeExtraction = {
  slug: 'volunteer',
  title: 'Volunteer',
  entityName: 'volunteer',
  fields: [
    { name: 'firstName', type: 'text', required: true },
    { name: 'bio', type: 'longText', required: false },
    { name: 'hoursPerWeek', type: 'number', required: false },
    { name: 'shiftCount', type: 'integer', required: false },
    { name: 'isActive', type: 'boolean', required: true },
    { name: 'joinedDate', type: 'date', required: true },
    { name: 'lastSeenAt', type: 'datetime', required: false },
    { name: 'email', type: 'email', required: false },
    { name: 'phone', type: 'phone', required: false },
    { name: 'status', type: 'enum', required: true, enumValues: ['active', 'on_leave', 'retired'] },
    { name: 'officeId', type: 'relation', required: false, relationTarget: 'office' },
  ],
  confidence: 0.92,
  notes: ['Field "isActive" not in brief but assumed standard.'],
};

describe('generate', () => {
  it('emits one _schema.ts + one migration.sql + one seed.ts + 7 messages patches', () => {
    const out = generate(fullExtraction, { migrationTs: '20260601000000' });
    const paths = out.files.map((f) => f.path);
    expect(paths).toContain('apps/web/_schema/volunteer.ts');
    expect(paths).toContain('apps/web/prisma/migrations/20260601000000_forge_volunteer/migration.sql');
    expect(paths).toContain('apps/web/prisma/seed/forge-volunteer.ts');
    const localePatches = paths.filter((p) => p.startsWith('apps/web/messages/'));
    expect(localePatches).toHaveLength(7);
  });

  it('maps each field type to the correct SQL column type', () => {
    const out = generate(fullExtraction, { migrationTs: '20260601000000' });
    const sql = out.files.find((f) => f.kind === 'migration')!.content;
    expect(sql).toMatch(/"first_name" VARCHAR\(255\) NOT NULL/);
    expect(sql).toMatch(/"bio" TEXT(?!\s+NOT)/); // longText → TEXT, optional
    expect(sql).toMatch(/"hours_per_week" DOUBLE PRECISION/);
    expect(sql).toMatch(/"shift_count" INTEGER/);
    expect(sql).toMatch(/"is_active" BOOLEAN NOT NULL/);
    expect(sql).toMatch(/"joined_date" DATE NOT NULL/);
    expect(sql).toMatch(/"last_seen_at" TIMESTAMP\(0\)/);
    expect(sql).toMatch(/"email" VARCHAR\(255\)/);
    expect(sql).toMatch(/"office_id" VARCHAR\(50\)/);
  });

  it('seed.ts uses deterministic sample values with no FK lookups', () => {
    const out = generate(fullExtraction, { migrationTs: '20260601000000' });
    const seed = out.files.find((f) => f.kind === 'seed')!.content;
    expect(seed).toContain('SENTINEL_ID');
    // Enum sample is the first value from enumValues.
    expect(seed).toContain('"active"');
    // Relation field defaults to null — caller fills in post-merge.
    expect(seed).toContain('officeId: null');
    // upsert keeps re-run idempotent.
    expect(seed).toContain('upsert');
  });

  it('seeds the en messages patch with raw labels and other locales with [TODO]', () => {
    const out = generate(fullExtraction, { migrationTs: '20260601000000' });
    const en = JSON.parse(out.files.find((f) => f.path === 'apps/web/messages/en.json.patch')!.content);
    const es = JSON.parse(out.files.find((f) => f.path === 'apps/web/messages/es.json.patch')!.content);
    expect(en['volunteer.title']).toBe('Volunteer');
    expect(es['volunteer.title']).toMatch(/^\[TODO\]/);
    // Every field gets a label key.
    expect(Object.keys(en)).toContain('volunteer.fields.firstName');
  });

  it('prefers labels.<locale> when the extractor provided them', () => {
    const ex: ForgeExtraction = {
      ...fullExtraction,
      fields: [{ name: 'firstName', type: 'text', required: true, labels: { es: 'Nombre' } }],
    };
    const out = generate(ex);
    const es = JSON.parse(out.files.find((f) => f.path === 'apps/web/messages/es.json.patch')!.content);
    expect(es['volunteer.fields.firstName']).toBe('Nombre');
  });

  it('PR body includes AI-confidence + ADR-025 mention + reviewer checklist', () => {
    const out = generate(fullExtraction);
    expect(out.prBody).toContain('0.92');
    expect(out.prBody).toContain('ADR-025');
    expect(out.prBody).toContain('Reviewer checklist');
    expect(out.prBody).toContain('Draft');
  });

  it('PR body annotates failed apply results', () => {
    const out = generate(fullExtraction, { applied: { typecheckPassed: false, prismaValidatePassed: true } });
    expect(out.prBody).toContain('typecheck: ❌');
    expect(out.prBody).toContain('prisma validate: ✅');
  });

  it('emits a stable branch name from the slug', () => {
    expect(generate(fullExtraction).branch).toBe('forge/volunteer');
  });
});
