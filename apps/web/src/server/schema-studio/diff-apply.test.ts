import { describe, expect, it } from 'vitest';
import {
  emitMigrationSql,
  emitSchemaAppend,
  emitModelBlock,
  invertDiff,
  migrationFolderName,
  migrationTimestamp,
} from './diff-apply';
import { isDestructive, schemaDiffSchema, type SchemaDiff } from './diff-types';

const addModelDiff: SchemaDiff = {
  ops: [{
    kind: 'addModel',
    name: 'beneficiary_note',
    fields: [
      { name: 'id', type: 'String', optional: false, unique: false, default: 'uuid()' },
      { name: 'body', type: 'String', optional: false, unique: false },
      { name: 'createdAt', type: 'DateTime', optional: false, unique: false, default: 'now()', mapTo: 'created_at' },
    ],
    indexes: [{ fields: ['createdAt'], unique: false, name: 'beneficiary_note_created_idx' }],
  }],
};

describe('emitMigrationSql', () => {
  it('emits CREATE TABLE with all columns for addModel', () => {
    const sql = emitMigrationSql(addModelDiff);
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "beneficiary_note"');
    expect(sql).toContain('"id" VARCHAR(255) NOT NULL PRIMARY KEY DEFAULT gen_random_uuid()::text');
    expect(sql).toContain('"body" VARCHAR(255) NOT NULL');
    expect(sql).toContain('"created_at" TIMESTAMP(0) NOT NULL DEFAULT now()');
    expect(sql).toContain('CREATE INDEX IF NOT EXISTS "beneficiary_note_created_idx"');
  });

  it('emits ALTER TABLE for addField', () => {
    const sql = emitMigrationSql({
      ops: [{
        kind: 'addField',
        model: 'beneficiary',
        field: { name: 'phoneVerified', type: 'Boolean', optional: false, unique: false, default: 'false', mapTo: 'phone_verified' },
      }],
    });
    expect(sql).toContain('ALTER TABLE "beneficiary" ADD COLUMN IF NOT EXISTS "phone_verified" BOOLEAN NOT NULL DEFAULT FALSE');
  });

  it('emits CREATE INDEX for addIndex', () => {
    const sql = emitMigrationSql({
      ops: [{ kind: 'addIndex', model: 'beneficiary', index: { fields: ['email'], unique: true } }],
    });
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS "beneficiary_email_idx" ON "beneficiary"("email")');
  });

  it('emits DROP TABLE for dropModel', () => {
    const sql = emitMigrationSql({ ops: [{ kind: 'dropModel', name: 'old_thing' }] });
    expect(sql).toContain('DROP TABLE IF EXISTS "old_thing" CASCADE');
  });

  it('emits DROP COLUMN for dropField', () => {
    const sql = emitMigrationSql({ ops: [{ kind: 'dropField', model: 'beneficiary', name: 'legacy_col' }] });
    expect(sql).toContain('ALTER TABLE "beneficiary" DROP COLUMN IF EXISTS "legacy_col"');
  });

  it('emits DROP INDEX for dropIndex', () => {
    const sql = emitMigrationSql({ ops: [{ kind: 'dropIndex', model: 'beneficiary', name: 'old_idx' }] });
    expect(sql).toContain('DROP INDEX IF EXISTS "old_idx"');
  });
});

describe('emitSchemaAppend / emitModelBlock', () => {
  it('emits a Prisma model block for addModel', () => {
    const text = emitSchemaAppend(addModelDiff);
    expect(text).toContain('model beneficiary_note {');
    expect(text).toContain('id');
    expect(text).toContain('@id');
    expect(text).toContain('@default(uuid())');
    expect(text).toContain('@@index([createdAt], map: "beneficiary_note_created_idx")');
  });

  it('returns empty string when only addField/addIndex/dropX ops present', () => {
    const text = emitSchemaAppend({
      ops: [
        { kind: 'addField', model: 'beneficiary', field: { name: 'phone', type: 'String', optional: true, unique: false } },
        { kind: 'dropModel', name: 'old_thing' },
      ],
    });
    expect(text).toBe('');
  });
});

describe('invertDiff', () => {
  it('inverts addModel to dropModel', () => {
    const inv = invertDiff(addModelDiff);
    expect(inv.ops).toEqual([{ kind: 'dropModel', name: 'beneficiary_note' }]);
  });

  it('inverts addField to dropField', () => {
    const inv = invertDiff({
      ops: [{ kind: 'addField', model: 'beneficiary', field: { name: 'phone', type: 'String', optional: false, unique: false } }],
    });
    expect(inv.ops).toEqual([{ kind: 'dropField', model: 'beneficiary', name: 'phone' }]);
  });

  it('inverts addIndex to dropIndex with derived name', () => {
    const inv = invertDiff({
      ops: [{ kind: 'addIndex', model: 'beneficiary', index: { fields: ['email'], unique: true } }],
    });
    expect(inv.ops).toEqual([{ kind: 'dropIndex', model: 'beneficiary', name: 'beneficiary_email_idx' }]);
  });

  it('refuses to invert destructive ops', () => {
    expect(() => invertDiff({ ops: [{ kind: 'dropModel', name: 'foo' }] })).toThrow(/Cannot invert/);
  });
});

describe('isDestructive', () => {
  it('returns false for additive diffs', () => {
    expect(isDestructive(addModelDiff)).toBe(false);
  });

  it('returns true when any op is a drop', () => {
    expect(isDestructive({ ops: [{ kind: 'dropModel', name: 'x' }] })).toBe(true);
    expect(isDestructive({
      ops: [
        { kind: 'addModel', name: 'a', fields: [{ name: 'id', type: 'String', optional: false, unique: false, default: 'uuid()' }] },
        { kind: 'dropField', model: 'a', name: 'x' },
      ],
    })).toBe(true);
  });
});

describe('schemaDiffSchema', () => {
  it('accepts a well-formed diff', () => {
    expect(schemaDiffSchema.safeParse(addModelDiff).success).toBe(true);
  });

  it('rejects empty ops array', () => {
    expect(schemaDiffSchema.safeParse({ ops: [] }).success).toBe(false);
  });

  it('rejects unsupported types', () => {
    const bad = {
      ops: [{ kind: 'addModel', name: 'x', fields: [{ name: 'id', type: 'BigInt', optional: false, unique: false }] }],
    };
    expect(schemaDiffSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects invalid model names', () => {
    const bad = {
      ops: [{ kind: 'addModel', name: 'BadName', fields: [{ name: 'id', type: 'String', optional: false, unique: false, default: 'uuid()' }] }],
    };
    expect(schemaDiffSchema.safeParse(bad).success).toBe(false);
  });
});

describe('migration name helpers', () => {
  it('produces YYYYMMDDHHmmss timestamp', () => {
    const ts = migrationTimestamp(new Date('2026-05-14T12:34:56Z'));
    expect(ts).toBe('20260514123456');
  });

  it('sanitizes draft names into folder slugs', () => {
    expect(migrationFolderName('20260514120000', 'Add Beneficiary Note!')).toBe('20260514120000_studio_add_beneficiary_note');
    expect(migrationFolderName('20260514120000', '')).toBe('20260514120000_studio_draft');
  });
});
