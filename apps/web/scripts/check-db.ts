import * as fs from 'fs';
import * as path from 'path';
import { PrismaClient } from '@prisma/client';

// Parse .env.local manually to set environment variables
const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const parts = trimmed.split('=');
    const firstPart = parts[0];
    if (firstPart === undefined) continue;
    const key = firstPart.trim();
    const val = parts.slice(1).join('=').trim().replace(/^['"]|['"]$/g, '');
    process.env[key] = val;
  }
}

const prisma = new PrismaClient();

async function main() {
  console.log("=== REPORT DEFINITIONS ===");
  const reports = await prisma.report_definition.findMany({
    where: { softDelete: false },
    select: {
      id: true,
      name: true,
      queryKey: true,
      tags: true,
      kind: true,
      status: true,
    }
  });
  console.dir(reports, { depth: null });

  console.log("\n=== CUSTOM QUERY DEFINITIONS ===");
  const customQueries = await prisma.custom_query_definition.findMany({
    where: { softDelete: false },
    select: {
      id: true,
      name: true,
      models: true,
      columns: true,
    }
  });
  console.dir(customQueries, { depth: null });
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
