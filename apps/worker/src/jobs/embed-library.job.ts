// embed-library: triggered on library item publish.
// Steps per item type:
//   document/image → extract text (pdf/docx/OCR) → chunk+embed → aiSummary → auto-tag
//   audio/video    → Whisper transcript → chunk+embed → aiSummary → auto-tag
//   link/embed     → embed name+description → aiSummary (brief)
import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { Readable } from 'node:stream';
import OpenAI from 'openai';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import Tesseract from 'tesseract.js';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { embed, embedBatch, fmtVector, chunkText } from '../ai/embedding';
import { complete } from '../ai/llm';
import { getFile } from '../storage';
import { env } from '../env';

interface EmbedLibraryJobData {
  libraryId: string;
}

// ─── File helpers ─────────────────────────────────────────────────────────────

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

async function extractTextFromBuffer(buf: Buffer, mime?: string | null, fileName?: string | null): Promise<string> {
  const ext = (fileName ?? '').split('.').pop()?.toLowerCase() ?? '';
  if (mime === 'application/pdf' || ext === 'pdf') {
    return (await pdfParse(buf)).text;
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === 'docx'
  ) {
    return (await mammoth.extractRawText({ buffer: buf })).value;
  }
  if (mime?.startsWith('image/') || ['jpg', 'jpeg', 'png', 'tiff', 'bmp'].includes(ext)) {
    return (await Tesseract.recognize(buf, 'eng')).data.text;
  }
  if (mime?.startsWith('text/') || ['txt', 'md', 'csv'].includes(ext)) {
    return buf.toString('utf-8');
  }
  return '';
}

async function whisperTranscribe(fileKey: string, fileName: string, fileMime: string): Promise<string> {
  if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY required for Whisper');
  const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  const stream = await getFile(fileKey);
  const buf = await streamToBuffer(stream);
  const file = new File([new Uint8Array(buf)], fileName, { type: fileMime });
  const result = await openai.audio.transcriptions.create({ model: 'whisper-1', file });
  return result.text;
}

// ─── LLM helpers ─────────────────────────────────────────────────────────────

async function generateSummary(name: string, text: string): Promise<string> {
  const excerpt = text.slice(0, 3000);
  return complete({
    system: 'You are a librarian assistant. Write a concise 2–3 sentence summary of the document. Use plain language. Do not mention the title.',
    user: `Document title: "${name}"\n\nContent excerpt:\n${excerpt}`,
    maxTokens: 300,
  });
}

async function generateTags(name: string, text: string): Promise<string[]> {
  const excerpt = text.slice(0, 2000);
  const raw = await complete({
    system: 'Extract 3–8 relevant topic tags from the document. Return ONLY a JSON array of lowercase strings, e.g. ["health","policy","training"].',
    user: `Title: "${name}"\nContent: ${excerpt}`,
    json: true,
    maxTokens: 200,
  });
  try {
    const start = raw.indexOf('[');
    const end = raw.lastIndexOf(']');
    if (start === -1 || end === -1) return [];
    const parsed = JSON.parse(raw.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

// ─── Chunk upsert (raw SQL, same pattern as embed-dms-chunk) ─────────────────

async function upsertChunk(libraryId: string, chunkIndex: number, content: string, vectorStr: string): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`
      INSERT INTO library_chunk (id, library_id, chunk_index, content, embedding)
      VALUES (gen_random_uuid()::varchar, ${libraryId}, ${chunkIndex}, ${content}, ${vectorStr}::vector)
      ON CONFLICT (library_id, chunk_index) DO UPDATE SET
        content   = EXCLUDED.content,
        embedding = EXCLUDED.embedding
    `,
  );
}

async function setEmbedding(libraryId: string, vectorStr: string): Promise<void> {
  await prisma.$executeRaw(
    Prisma.sql`UPDATE library SET embedding = ${vectorStr}::vector WHERE id = ${libraryId}`,
  );
}

// ─── Worker ──────────────────────────────────────────────────────────────────

export const embedLibraryWorker = new Worker<EmbedLibraryJobData>(
  'embed-library',
  async (job) => {
    const { libraryId } = job.data;

    const item = await prisma.library.findFirst({
      where: { id: libraryId, softDelete: false },
      select: { id: true, name: true, description: true, type: true, fileKey: true, fileMime: true, fileName: true },
    });

    if (!item) {
      logger.warn({ libraryId }, 'embed-library: item not found, skipping');
      return;
    }

    await job.updateProgress(5);

    let fullText = '';
    let transcript = '';

    // ── Audio / Video → Whisper ──
    if (['audio', 'video'].includes(item.type) && item.fileKey) {
      try {
        transcript = await whisperTranscribe(
          item.fileKey,
          item.fileName ?? `${item.type}.bin`,
          item.fileMime ?? 'audio/mpeg',
        );
        await prisma.$executeRaw(
          Prisma.sql`UPDATE library SET ai_transcript = ${transcript} WHERE id = ${libraryId}`,
        );
        fullText = transcript;
      } catch (err) {
        logger.warn({ err, libraryId }, 'embed-library: Whisper failed, using name+description');
        fullText = `${item.name}. ${item.description ?? ''}`;
      }
    }
    // ── Document / Image → OCR / parse ──
    else if (['document', 'image'].includes(item.type) && item.fileKey) {
      try {
        const stream = await getFile(item.fileKey);
        const buf = await streamToBuffer(stream);
        fullText = await extractTextFromBuffer(buf, item.fileMime, item.fileName);
      } catch (err) {
        logger.warn({ err, libraryId }, 'embed-library: text extraction failed, using name+description');
        fullText = `${item.name}. ${item.description ?? ''}`;
      }
    }
    // ── Link / Embed → name + description ──
    else {
      fullText = `${item.name}. ${item.description ?? ''}`;
    }

    await job.updateProgress(40);

    // ── Chunk + embed ──
    const chunks = chunkText(fullText);
    if (chunks.length > 0) {
      const BATCH = 50;
      for (let i = 0; i < chunks.length; i += BATCH) {
        const slice = chunks.slice(i, i + BATCH);
        const vectors = await embedBatch(slice);
        for (let j = 0; j < slice.length; j++) {
          const content = slice[j];
          const vector = vectors[j];
          if (content && vector) {
            await upsertChunk(libraryId, i + j, content, fmtVector(vector));
          }
        }
      }
    }

    await job.updateProgress(70);

    // ── Whole-item embedding (first ~4000 chars for summary signal) ──
    const summaryText = `${item.name}. ${item.description ?? ''}. ${fullText.slice(0, 4000)}`;
    const itemVector = await embed(summaryText);
    await setEmbedding(libraryId, fmtVector(itemVector));

    await job.updateProgress(80);

    // ── AI summary ──
    if (fullText.trim().length > 50) {
      const summary = await generateSummary(item.name, fullText).catch((err) => {
        logger.warn({ err, libraryId }, 'embed-library: summary failed');
        return '';
      });
      if (summary) {
        await prisma.$executeRaw(
          Prisma.sql`UPDATE library SET ai_summary = ${summary} WHERE id = ${libraryId}`,
        );
      }
    }

    await job.updateProgress(90);

    // ── Auto-tag ──
    if (fullText.trim().length > 100) {
      const newTags = await generateTags(item.name, fullText).catch((err) => {
        logger.warn({ err, libraryId }, 'embed-library: auto-tag failed');
        return [] as string[];
      });
      if (newTags.length > 0) {
        const existing = await prisma.library.findUnique({ where: { id: libraryId }, select: { tags: true } });
        const prev = Array.isArray(existing?.tags) ? (existing.tags as string[]) : [];
        const merged = Array.from(new Set([...prev, ...newTags])).slice(0, 30);
        await prisma.library.update({ where: { id: libraryId }, data: { tags: merged, updatedAt: Date.now() } });
      }
    }

    await job.updateProgress(100);
    logger.info({ jobId: job.id, libraryId, type: item.type, chunks: chunks.length }, 'embed-library: done');
  },
  { connection: redis, concurrency: 2 },
);

embedLibraryWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id, data: job?.data }, 'embed-library: job failed');
});
