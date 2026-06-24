// One-shot, idempotent backfill for Casper A+B slice 0:
//  1) caseCode for beneficiaries that lack one: FOC-<office.code>-<seq4> per office.
//  2) activity_event.specialistId → activity_event_specialist (isCreator=true).
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function backfillCaseCodes() {
  const offices = await prisma.office.findMany({ select: { id: true, code: true } });
  for (const office of offices) {
    const benes = await prisma.beneficiary.findMany({
      where: { officeId: office.id, caseCode: null, softDelete: false },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    // Continue numbering after any existing codes for this office.
    const existing = await prisma.beneficiary.count({ where: { officeId: office.id, caseCode: { not: null } } });
    let seq = existing;
    for (const b of benes) {
      seq += 1;
      const code = `FOC-${office.code}-${String(seq).padStart(4, '0')}`;
      await prisma.beneficiary.update({ where: { id: b.id }, data: { caseCode: code, updatedAt: Date.now() } });
    }
    if (benes.length) console.log(`  ✓ ${office.code}: ${benes.length} caseCodes`);
  }
}

async function backfillSpecialists() {
  const events = await prisma.activity_event.findMany({
    where: { specialistId: { not: null }, specialists: { none: {} } },
    select: { id: true, specialistId: true },
  });
  for (const e of events) {
    await prisma.activity_event_specialist.create({
      data: { activityEventId: e.id, userId: e.specialistId!, isCreator: true },
    });
  }
  console.log(`  ✓ activity-event specialists backfilled: ${events.length}`);
}

async function main() {
  await backfillCaseCodes();
  await backfillSpecialists();
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    prisma.$disconnect();
    process.exit(1);
  });
