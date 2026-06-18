import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { embed, fmtVector } from '../ai/embedding';

interface EmbedBeneficiaryJobData {
  beneficiaryId: string;
}

function buildContent(b: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  genderCt?: string | null;
  gradeLevel?: string | null;
  cityCt?: string | null;
  teacherCt?: string | null;
  status?: string | null;
  birthDate?: Date | null;
}): string {
  const parts = [
    b.firstName && `First name: ${b.firstName}`,
    b.lastName && `Last name: ${b.lastName}`,
    b.email && `Email: ${b.email}`,
    b.genderCt && `Gender: ${b.genderCt}`,
    b.gradeLevel && `Grade: ${b.gradeLevel}`,
    b.cityCt && `City: ${b.cityCt}`,
    b.teacherCt && `Teacher: ${b.teacherCt}`,
    b.status && `Status: ${b.status}`,
    b.birthDate && `Birth date: ${b.birthDate.toISOString().split('T')[0]}`,
  ].filter(Boolean);
  return parts.join('. ');
}

export const embedBeneficiaryWorker = new Worker<EmbedBeneficiaryJobData>(
  'embed-beneficiary',
  async (job) => {
    const { beneficiaryId } = job.data;

    const ben = await prisma.beneficiary.findFirst({
      where: { id: beneficiaryId, softDelete: false },
    });
    if (!ben) {
      // Gone or soft-deleted → drop it from the index so search/semantic never
      // surfaces a deleted beneficiary.
      await prisma.$executeRaw(
        Prisma.sql`DELETE FROM search_index WHERE entity_type = 'beneficiary' AND entity_id = ${beneficiaryId}`,
      );
      logger.info({ beneficiaryId }, 'embed-beneficiary: not found/deleted, removed from index');
      return;
    }

    await job.updateProgress(20);

    const content = buildContent(ben);
    if (!content.trim()) {
      logger.warn({ beneficiaryId }, 'embed-beneficiary: empty content, skipping');
      return;
    }

    const vector = await embed(content);
    const vectorStr = fmtVector(vector);

    await job.updateProgress(80);

    const now = Date.now();
    await prisma.$executeRaw(
      Prisma.sql`
        INSERT INTO search_index (id, entity_type, entity_id, content, embedding, office_id, updated_at)
        VALUES (gen_random_uuid()::varchar, 'beneficiary', ${beneficiaryId}, ${content}, ${vectorStr}::vector, ${ben.officeId ?? null}, ${now})
        ON CONFLICT (entity_type, entity_id) DO UPDATE SET
          content    = EXCLUDED.content,
          embedding  = EXCLUDED.embedding,
          office_id  = EXCLUDED.office_id,
          updated_at = EXCLUDED.updated_at
      `,
    );

    await job.updateProgress(100);
    logger.info({ jobId: job.id, beneficiaryId }, 'embed-beneficiary: done');
  },
  { connection: redis, concurrency: 5 },
);

embedBeneficiaryWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'embed-beneficiary: job failed');
});
