// `ga10 dms list | summary` — DMS inspection from the CLI.
import { prisma } from '../../src/server/prisma';
import { listAll, summarize } from '../../src/server/repositories/dms.repository';

export async function run(args: string[]): Promise<void> {
  const [sub] = args;
  switch (sub) {
    case 'list': {
      const { items, total } = await listAll(prisma, { limit: 100, offset: 0 });
      console.log(`${total} document${total === 1 ? '' : 's'}`);
      for (const d of items) {
        const size = d.fileSize ? `${Math.round(Number(d.fileSize))}B` : '—';
        console.log(`  · ${d.name.padEnd(28)} ${(d.categoryCt ?? '—').padEnd(12)} ${size.padStart(7)}  ${d.fileMime ?? ''}`);
      }
      return;
    }
    case 'summary': {
      const s = await summarize(prisma);
      console.log(`total: ${s.total}`);
      console.log(`last 7 days: ${s.last7Days}`);
      console.log('by category:');
      for (const c of s.byCategory) console.log(`  · ${c.category}: ${c.count}`);
      return;
    }
    default:
      console.error('Usage: ga10 dms list | ga10 dms summary');
      process.exitCode = 2;
  }
}
