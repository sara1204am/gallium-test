/**
 * One-shot i18n seed: dumps static JSON message files → `translation` table.
 * Idempotent — uses upsert; safe to re-run after adding new keys.
 *
 * Usage: DATABASE_URL=... pnpm tsx scripts/seed-i18n.ts
 */
import { PrismaClient } from '@prisma/client';
import { readFileSync, readdirSync } from 'fs';
import { join, basename, dirname } from 'path';
import { fileURLToPath } from 'url';

const prisma = new PrismaClient();
const __dirname = dirname(fileURLToPath(import.meta.url));
const MESSAGES_DIR = join(__dirname, '../messages');

type NestedObj = { [k: string]: string | NestedObj };

function flattenKeys(obj: NestedObj, prefix = ''): Array<{ key: string; value: string }> {
  const result: Array<{ key: string; value: string }> = [];
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') {
      result.push({ key: fullKey, value: v });
    } else {
      result.push(...flattenKeys(v as NestedObj, fullKey));
    }
  }
  return result;
}

async function main() {
  const files = readdirSync(MESSAGES_DIR).filter((f) => f.endsWith('.json'));
  let inserted = 0;

  for (const file of files) {
    const lang = basename(file, '.json');
    const content = JSON.parse(readFileSync(join(MESSAGES_DIR, file), 'utf8')) as NestedObj;

    for (const [module, value] of Object.entries(content)) {
      const pairs =
        typeof value === 'string'
          ? [{ key: '', value }]
          : flattenKeys(value as NestedObj);

      for (const { key, value: val } of pairs) {
        await prisma.translation.upsert({
          where: { module_key_lang: { module, key, lang } },
          update: { value: val, updatedAt: Date.now() },
          create: { module, key, lang, value: val, updatedAt: Date.now() },
        });
        inserted++;
      }
    }
  }

  console.log(`✓ Seeded ${inserted} translation rows across ${files.length} locales.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
