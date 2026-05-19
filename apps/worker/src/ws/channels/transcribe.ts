// Transcribe channel — client sends `transcribe:start` with a jobId; the
// BullMQ transcription worker (Tier 2) emits `job:progress` + `transcribe:done`
// back via hub.emit(`user:<id>`, ...).
// For Tier 1 this handler only acknowledges the request and emits a stub response.
import type { WebSocket } from 'ws';
import { hub } from '../hub';
import { logger } from '../../logger';

interface TranscribeStartPayload {
  jobId?: string;
  lang?: string;
}

export function handleTranscribeStart(socket: WebSocket, userId: string, payload: TranscribeStartPayload): void {
  const jobId = payload.jobId ?? `stub-${Date.now()}`;
  logger.info({ userId, jobId }, 'transcribe:start received (stub)');

  // Tier 1 stub: immediately return a done event with placeholder text.
  // Replace with BullMQ job enqueue in Tier 2.
  setTimeout(() => {
    hub.emit(`user:${userId}`, 'transcribe:done', { jobId, text: '' });
  }, 100);
}
