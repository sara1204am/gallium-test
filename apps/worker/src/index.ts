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
import { embedSearchWorker } from './jobs/embed-search.job';
import { embedLibraryWorker } from './jobs/embed-library.job';
import { entityAuditWorker } from './jobs/entity-audit.job';
import { ocrWorker } from './jobs/ocr.job';
import { whisperWorker } from './jobs/whisper.job';
import { parseDocWorker } from './jobs/parse-doc.job';
import { anonymizerWorker } from './jobs/anonymizer.job';
import { dataImportValidateWorker } from './jobs/data-import-validate.job';
import { dataImportExecuteWorker } from './jobs/data-import-execute.job';
import { aiEvalWorker } from './jobs/ai-eval.job';
import { helpdeskWorker } from './jobs/helpdesk.job';
import { agentWorker } from './jobs/agent.job';
import { standaloneAlertWorker } from './jobs/standalone-alert.job';
import { formEngineAnalyzeWorker } from './jobs/form-engine-analyze.job';
import { formEngineTranslateWorker } from './jobs/form-engine-translate.job';
import { formEnginePivotRefreshWorker } from './jobs/form-engine-pivot-refresh.job';
import { formEngineExportWorker } from './jobs/form-engine-export.job';
// TODO(form-redesign): form-webhook worker removed in Phase 0 teardown; rebuilt in a later phase.
import { contactFollowupScoreWorker } from './jobs/contact-followup-score.job';
import { contactSmartTagWorker } from './jobs/contact-smart-tag.job';
import { contactEmbedWorker } from './jobs/contact-embed.job';
import { contactEnrichWorker } from './jobs/contact-enrich.job';
import { bugReportAiWorker } from './jobs/bug-report-ai.job';
import { reportGenerateWorker } from './jobs/report-generate.job';
import { reportSubscriptionWorker } from './jobs/report-subscription.job';
import { reportBroadcastWorker } from './jobs/report-broadcast.job';
import { reportDocxImportWorker } from './jobs/report-docx-import.job';
import { bugReportPdfWorker } from './jobs/bug-report-pdf.job';
import { bugReportAnalyticsWorker } from './jobs/bug-report-analytics.job';
import { translationAiWorker } from './jobs/translation-ai.job';
import { generateFaviconSizesWorker } from './jobs/generate-favicon-sizes.job';
import { pushFanoutWorker } from './jobs/push-fanout.job';
import { portalDataExportWorker } from './jobs/portal-data-export.job';
import { portalAccountAnonymizerWorker, portalAnonymizerSchedulerJob } from './scheduler/portal-anonymizer';
import { portalFormDueNotifyJob } from './scheduler/portal-form-due-notify';
import { redis } from './redis';
import { prisma } from './prisma';
import { closeBrowser } from './chromium';
import { bullBoardRouter } from './bull-board';
import { libraryExpiryJob } from './scheduler/library-expiry';
import { consentExpiryJob } from './scheduler/consent-expiry';
import { libraryOrphanSweepJob } from './scheduler/library-orphan-sweep';
import { retentionJob } from './scheduler/retention';
import { refreshViewsJob } from './scheduler/refresh-views';
import { aiSpikeDetectJob } from './scheduler/ai-spike-detect';
import { aiEvalNightlyJob } from './scheduler/ai-eval-nightly';
import { logInsightsNightlyJob } from './scheduler/log-insights-nightly';
import { broadcastReaperJob } from './scheduler/broadcast-reaper';
import { bugReportDigestJob } from './scheduler/bug-report-digest.scheduler';
import { alertScheduledJob } from './scheduler/alert-scheduled.scheduler';
import { pivotSweepJob } from './scheduler/pivot-sweep';
import { initThemeBroadcast } from './channels/theme-broadcast';
import { initSignatureBroadcast } from './channels/signature-broadcast';
import { initCatalogBroadcast } from './channels/catalog-broadcast';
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
initCatalogBroadcast();

export const scheduler = new ToadScheduler();
if (env.SCHEDULER_LIBRARY_EXPIRY_ENABLED)         scheduler.addSimpleIntervalJob(libraryExpiryJob);
if (env.SCHEDULER_CONSENT_EXPIRY_ENABLED)         scheduler.addSimpleIntervalJob(consentExpiryJob);
if (env.SCHEDULER_LIBRARY_ORPHAN_SWEEP_ENABLED)   scheduler.addSimpleIntervalJob(libraryOrphanSweepJob);
if (env.SCHEDULER_RETENTION_ENABLED)              scheduler.addSimpleIntervalJob(retentionJob);
if (env.SCHEDULER_REFRESH_VIEWS_ENABLED)          scheduler.addSimpleIntervalJob(refreshViewsJob);
if (env.SCHEDULER_AI_SPIKE_DETECT_ENABLED)        scheduler.addSimpleIntervalJob(aiSpikeDetectJob);
if (env.SCHEDULER_AI_EVAL_NIGHTLY_ENABLED)        scheduler.addSimpleIntervalJob(aiEvalNightlyJob);
if (env.SCHEDULER_LOG_INSIGHTS_NIGHTLY_ENABLED)   scheduler.addCronJob(logInsightsNightlyJob);
if (env.SCHEDULER_BROADCAST_REAPER_ENABLED)       scheduler.addSimpleIntervalJob(broadcastReaperJob);
if (env.SCHEDULER_BUG_REPORT_DIGEST_ENABLED)      scheduler.addCronJob(bugReportDigestJob);
if (env.SCHEDULER_ALERT_SCHEDULED_ENABLED)        scheduler.addSimpleIntervalJob(alertScheduledJob);
if (env.SCHEDULER_PIVOT_SWEEP_ENABLED)            scheduler.addSimpleIntervalJob(pivotSweepJob);
if (env.SCHEDULER_PORTAL_ANONYMIZER_ENABLED)      scheduler.addSimpleIntervalJob(portalAnonymizerSchedulerJob);
if (env.SCHEDULER_PORTAL_FORM_DUE_NOTIFY_ENABLED) scheduler.addSimpleIntervalJob(portalFormDueNotifyJob);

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
    embedSearchWorker.close(),
    embedLibraryWorker.close(),
    entityAuditWorker.close(),
    ocrWorker.close(),
    whisperWorker.close(),
    parseDocWorker.close(),
    anonymizerWorker.close(),
    dataImportValidateWorker.close(),
    dataImportExecuteWorker.close(),
    aiEvalWorker.close(),
    helpdeskWorker.close(),
    agentWorker.close(),
    standaloneAlertWorker.close(),
    formEngineAnalyzeWorker.close(),
    formEngineTranslateWorker.close(),
    formEnginePivotRefreshWorker.close(),
    formEngineExportWorker.close(),
    // TODO(form-redesign): form-webhook worker close() call removed in Phase 0 teardown; rebuilt in a later phase.
    contactFollowupScoreWorker.close(),
    contactSmartTagWorker.close(),
    contactEmbedWorker.close(),
    contactEnrichWorker.close(),
    bugReportAiWorker.close(),
    reportGenerateWorker.close(),
    reportSubscriptionWorker.close(),
    reportBroadcastWorker.close(),
    reportDocxImportWorker.close(),
    bugReportPdfWorker.close(),
    bugReportAnalyticsWorker.close(),
    translationAiWorker.close(),
    generateFaviconSizesWorker.close(),
    pushFanoutWorker.close(),
    portalDataExportWorker.close(),
    portalAccountAnonymizerWorker.close(),
  ]);
  // Workers are drained (no job mid-render) — now tear down the shared Chromium.
  await closeBrowser();
  wss.close();
  httpServer.close();
  await redis.quit();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

export { hub };
