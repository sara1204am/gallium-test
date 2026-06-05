import { createServer } from 'node:http';
import express from 'express';
import { WebSocketServer } from 'ws';
import { ToadScheduler } from 'toad-scheduler';
import { logger } from './logger';
import { env } from './env';
import { handleUpgrade } from './ws/connection';
import { hub } from './ws/hub';
import { notificationWorker } from './jobs/notification.job';
import { emailWorker } from './jobs/email.job';
import { dmsScanWorker } from './jobs/dms-scan.job';
import { libraryScanWorker } from './jobs/library-scan.job';
import { embedBeneficiaryWorker } from './jobs/embed-beneficiary.job';
import { embedDmsChunkWorker } from './jobs/embed-dms-chunk.job';
import { embedLibraryWorker } from './jobs/embed-library.job';
import { entityAuditWorker } from './jobs/entity-audit.job';
import { ocrWorker } from './jobs/ocr.job';
import { whisperWorker } from './jobs/whisper.job';
import { parseDocWorker } from './jobs/parse-doc.job';
import { anonymizerWorker } from './jobs/anonymizer.job';
import { dataImportWorker } from './jobs/data-import.job';
import { aiEvalWorker } from './jobs/ai-eval.job';
import { helpdeskWorker } from './jobs/helpdesk.job';
import { agentWorker } from './jobs/agent.job';
import { standaloneAlertWorker } from './jobs/standalone-alert.job';
import { formEngineAnalyzeWorker } from './jobs/form-engine-analyze.job';
import { formEngineTranslateWorker } from './jobs/form-engine-translate.job';
import { contactFollowupScoreWorker } from './jobs/contact-followup-score.job';
import { contactImportBulkWorker } from './jobs/contact-import-bulk.job';
import { contactSmartTagWorker } from './jobs/contact-smart-tag.job';
import { contactEmbedWorker } from './jobs/contact-embed.job';
import { contactEnrichWorker } from './jobs/contact-enrich.job';
import { bugReportAiWorker } from './jobs/bug-report-ai.job';
import { reportGenerateWorker } from './jobs/report-generate.job';
import { reportSubscriptionWorker } from './jobs/report-subscription.job';
import { reportBroadcastWorker } from './jobs/report-broadcast.job';
import { reportDocxImportWorker } from './jobs/report-docx-import.job';
import { redis } from './redis';
import { prisma } from './prisma';
import { bullBoardRouter } from './bull-board';
import { libraryExpiryJob } from './scheduler/library-expiry';
import { libraryOrphanSweepJob } from './scheduler/library-orphan-sweep';
import { retentionJob } from './scheduler/retention';
import { refreshViewsJob } from './scheduler/refresh-views';
import { aiSpendRefreshJob } from './scheduler/ai-spend-refresh';
import { aiSpikeDetectJob } from './scheduler/ai-spike-detect';
import { aiEvalNightlyJob } from './scheduler/ai-eval-nightly';
import { logInsightsNightlyJob } from './scheduler/log-insights-nightly';
import { broadcastReaperJob } from './scheduler/broadcast-reaper';
import { initThemeBroadcast } from './channels/theme-broadcast';
import { initSignatureBroadcast } from './channels/signature-broadcast';
import { mountMcp } from './mcp-runtime';

const app = express();

// MCP runtime uses raw JSON-RPC bodies — express.json() must run before
// the SSE mount so `app.post('/mcp/messages')` can read req.body.
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', connections: hub.totalConnections() });
});

app.use('/admin/queues', bullBoardRouter);

// Tier 3 — Runtime MCP (SSE) at GET /mcp + POST /mcp/messages.
mountMcp(app);

const httpServer = createServer(app);

export const wss = new WebSocketServer({ server: httpServer, path: env.WS_PATH });

wss.on('connection', (socket, req) => {
  // handleUpgrade authenticates, registers in hub, and wires message dispatch.
  handleUpgrade(socket, req).catch((err) => {
    logger.error({ err }, 'ws: unhandled error in handleUpgrade');
    socket.terminate();
  });
});

initThemeBroadcast();
initSignatureBroadcast();

export const scheduler = new ToadScheduler();
if (env.SCHEDULER_LIBRARY_EXPIRY_ENABLED)         scheduler.addSimpleIntervalJob(libraryExpiryJob);
if (env.SCHEDULER_LIBRARY_ORPHAN_SWEEP_ENABLED)   scheduler.addSimpleIntervalJob(libraryOrphanSweepJob);
if (env.SCHEDULER_RETENTION_ENABLED)              scheduler.addSimpleIntervalJob(retentionJob);
if (env.SCHEDULER_REFRESH_VIEWS_ENABLED)          scheduler.addSimpleIntervalJob(refreshViewsJob);
if (env.SCHEDULER_AI_SPEND_REFRESH_ENABLED)       scheduler.addSimpleIntervalJob(aiSpendRefreshJob);
if (env.SCHEDULER_AI_SPIKE_DETECT_ENABLED)        scheduler.addSimpleIntervalJob(aiSpikeDetectJob);
if (env.SCHEDULER_AI_EVAL_NIGHTLY_ENABLED)        scheduler.addSimpleIntervalJob(aiEvalNightlyJob);
if (env.SCHEDULER_LOG_INSIGHTS_NIGHTLY_ENABLED)   scheduler.addCronJob(logInsightsNightlyJob);
if (env.SCHEDULER_BROADCAST_REAPER_ENABLED)       scheduler.addSimpleIntervalJob(broadcastReaperJob);

httpServer.listen(env.WORKER_PORT, () => {
  logger.info(`worker listening on :${env.WORKER_PORT}${env.WS_PATH}`);
});

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'shutting down worker');
  scheduler.stop();
  await Promise.all([
    notificationWorker.close(),
    emailWorker.close(),
    dmsScanWorker.close(),
    libraryScanWorker.close(),
    embedBeneficiaryWorker.close(),
    embedDmsChunkWorker.close(),
    embedLibraryWorker.close(),
    entityAuditWorker.close(),
    ocrWorker.close(),
    whisperWorker.close(),
    parseDocWorker.close(),
    anonymizerWorker.close(),
    dataImportWorker.close(),
    aiEvalWorker.close(),
    helpdeskWorker.close(),
    agentWorker.close(),
    standaloneAlertWorker.close(),
    formEngineAnalyzeWorker.close(),
    formEngineTranslateWorker.close(),
    contactFollowupScoreWorker.close(),
    contactImportBulkWorker.close(),
    contactSmartTagWorker.close(),
    contactEmbedWorker.close(),
    contactEnrichWorker.close(),
    bugReportAiWorker.close(),
    reportGenerateWorker.close(),
    reportSubscriptionWorker.close(),
    reportBroadcastWorker.close(),
    reportDocxImportWorker.close(),
  ]);
  wss.close();
  httpServer.close();
  await redis.quit();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

export { hub };
