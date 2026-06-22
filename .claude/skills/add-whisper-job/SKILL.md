---
name: add-whisper-job
description: "Use when adding an audio transcription job (OpenAI Whisper API) — beneficiary interview recordings, voice notes, call center audio. Triggers on 'transcribe audio', 'add Whisper job', 'speech-to-text for X', 'audio upload pipeline'. Specific to Gallium: BullMQ queue `whisper` in `apps/worker/src/queues.ts`, OpenAI Whisper API (`whisper-1`) via the official `openai` SDK, 25 MB hard limit per call, language hint must be passed when known to skip auto-detect cost."
---

# Add Whisper Job

## When to Use

- Adding or extending an audio transcription pipeline (interviews, voice notes, recordings).
- Need segment-level timestamps for downstream UI (e.g. click-to-jump on a waveform).
- Need the detected (or hinted) language surfaced for i18n audit.
- Skip when the audio is short and pre-transcribed, or when you only need a flag (use a lightweight classification call instead).

## Inputs

- Source of the audio (S3 bucket + key) and the audio format (`mp3`, `wav`, `m4a`, `webm`, `ogg`).
- Whether the language is known up front (always pass `language` if so — see conventions).
- Desired `response_format` (`verbose_json` for segments + duration, `json` for plain text, `srt`/`vtt` for subtitles).
- Concurrency (default 1 — OpenAI rate-limits aggressively).
- Output location (default `s3://documents/<id>/transcript.json`).

## Output

- `apps/worker/src/jobs/whisper.job.ts` — `WhisperProcessor` exported.
- Types in `packages/shared/src/types/jobs.ts` (`WhisperJobData`, `WhisperJobResult`).
- Zod mirror in `packages/shared/src/schemas/jobs.ts`.
- Queue registered in `apps/worker/src/queues.ts` and bull-board adapter in `apps/worker/src/bull-board.ts`.
- Imported (worker starts) in `apps/worker/src/index.ts`.
- Producer in `apps/web/src/server/queues/whisper.queue.ts`.
- Caller: a new audio upload route (typically `apps/web/src/app/api/audio/route.ts`) or an extension of the documents route.

## Workflow

1. **Types** — `packages/shared/src/types/jobs.ts`:
   ```ts
   export interface WhisperJobData {
     audioId: string;
     userId: string;
     bucket: string;
     objectKey: string;
     language?: string;     // ISO-639-1 (e.g. 'es'); pass when known
     format: 'mp3' | 'wav' | 'm4a' | 'webm' | 'ogg';
   }
   export interface WhisperSegment { start: number; end: number; text: string; }
   export interface WhisperJobResult {
     transcriptKey: string;  // s3://documents/<id>/transcript.json
     duration: number;       // seconds
     language: string;       // ISO-639-1 returned by Whisper
     segments: WhisperSegment[];
   }
   ```
2. **Zod** mirror; `format: z.enum(['mp3','wav','m4a','webm','ogg'])`.
3. **Processor** — `apps/worker/src/jobs/whisper.job.ts`:
   ```ts
   import { Worker, Job } from 'bullmq';
   import OpenAI from 'openai';
   import { getObject, putFile } from '../storage';
   import { bullmqConnection } from '../queues';

   const openai = new OpenAI();

   export async function processWhisper(job: Job<WhisperJobData, WhisperJobResult>): Promise<WhisperJobResult> {
     const buf = await getObject(job.data.bucket, job.data.objectKey);

     // ponytail: Whisper has a hard 25MB limit — fail loud with a chunking hint instead of a vague 400.
     if (buf.byteLength > 25 * 1024 * 1024) {
       throw new Error('whisper.audio_too_large'); // caller must chunk upstream.
     }

     const file = new File([buf], `${job.data.audioId}.${job.data.format}`, { type: `audio/${job.data.format}` });
     const params: OpenAI.Audio.TranscriptionParams = {
       file,
       model: 'whisper-1',
       response_format: 'verbose_json',
       timestamp_granularities: ['segment'],
     };
     if (job.data.language) params.language = job.data.language;

     const result = await openai.audio.transcriptions.create(params);

     const transcriptKey = `documents/${job.data.audioId}/transcript.json`;
     const payload = { duration: result.duration, language: result.language, segments: result.segments };
     await putFile(transcriptKey, Buffer.from(JSON.stringify(payload, null, 2)), 'application/json');

     return {
       transcriptKey,
       duration: result.duration,
       language: result.language,
       segments: result.segments.map(s => ({ start: s.start, end: s.end, text: s.text })),
     };
   }

   export const whisperWorker = new Worker('whisper', processWhisper, {
     connection: bullmqConnection,
     concurrency: 1,
     limiter: { max: 1, duration: 1000 }, // ponytail: OpenAI rate-limits whisper-1 to ~50 req/min org-wide.
   });
   ```
4. **Queue registration** — `apps/worker/src/queues.ts`: `defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 10_000 }, removeOnFail: { age: 7*24*60*60 } }`.
5. **Bull-board** — `apps/worker/src/bull-board.ts`: `new BullMQAdapter(new Queue('whisper', { connection: redis }))`.
6. **Index** — `apps/worker/src/index.ts`: `import { whisperWorker } from './jobs/whisper.job'`.
7. **Producer** — `apps/web/src/server/queues/whisper.queue.ts` mirrors the data type; `enqueueWhisper(data)` returns `job.id`.
8. **Caller** — in `apps/web/src/app/api/audio/route.ts` (new) or the documents route (extended), parse with `whisperJobDataSchema`, `await enqueueWhisper(...)`, return `202 { jobId }`.
9. **Test** — `vi.mock('openai')`. Cover: happy path (segments returned + uploaded), 25 MB rejection, missing-language auto-detect path (assert `language` NOT in params).

## Project Conventions

- **Concurrency 1 / limiter 1-per-second** — OpenAI's `whisper-1` is rate-limited per organization. Raising this without confirmed quota causes 429 storms that BullMQ retries make worse.
- **25 MB hard limit** — fail loud at the worker, not at the API. Chunking belongs upstream in the upload route (`ffmpeg` → segments) when the source allows.
- **Always pass `language` when known** — improves accuracy and skips the model's first-pass auto-detect, which materially cuts latency for short clips.
- **`response_format: 'verbose_json'`** — required for `segments`. Use `srt`/`vtt` only when producing subtitles (separate job).
- **PII** — do not write the raw audio bytes to console. Log `audioId`, `userId`, `duration`, `language`. The transcript itself is sensitive — store encrypted at rest if your bucket policy permits.
- **OpenAI SDK** — reuse the shared client (`apps/worker/src/services/openai.ts`) instead of `new OpenAI()` directly when one exists.
- **`putFile` from `apps/worker/src/storage.ts`** — do not instantiate your own S3 client.

## Reference

- OpenAI Whisper API: https://platform.openai.com/docs/api-reference/audio/createTranscription
- Storage helper: `apps/worker/src/storage.ts:23` (`putFile`).
- BullMQ pattern: `.claude/skills/add-background-job/SKILL.md`.
- Related: `.claude/skills/add-ocr-job/SKILL.md` (text-from-image sibling).
- ADR: `docs/adr/0007-document-pipeline.md`.
