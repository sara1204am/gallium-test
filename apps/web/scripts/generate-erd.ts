import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const prismaDir = join(__dirname, '..', 'prisma');
const schemaPath = join(prismaDir, 'schema.prisma');
const tempSchemaPath = join(prismaDir, 'schema-erd.prisma');

const ERD_GENERATOR_BLOCK = `
generator erd {
  provider = "prisma-erd-generator"
  output   = "../docs/db-schema.svg"
}
`;

function main() {
  if (!existsSync(schemaPath)) {
    console.error(`Main schema not found at ${schemaPath}`);
    process.exit(1);
  }

  const mainSchema = readFileSync(schemaPath, 'utf-8');
  const updated = mainSchema.replace(
    /(generator client \{[\s\S]*?\n\})/,
    (match) => `${match}${ERD_GENERATOR_BLOCK}`,
  );

  writeFileSync(tempSchemaPath, updated, 'utf-8');
  console.log(`Temp schema written to ${tempSchemaPath}`);

  try {
    execSync('npx prisma generate --schema=prisma/schema-erd.prisma', {
      cwd: join(__dirname, '..'),
      stdio: 'inherit',
    });
    console.log('ERD diagram generated successfully');
  } finally {
    if (existsSync(tempSchemaPath)) {
      unlinkSync(tempSchemaPath);
      console.log('Temp schema cleaned up');
    }
  }
}

main();
