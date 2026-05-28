import * as Sentry from '@sentry/nextjs';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { init } = await import('@sentry/nextjs');
    init({
      dsn: process.env.SENTRY_DSN,
      enabled: process.env.NODE_ENV === 'production',
      tracesSampleRate: 0.1,
    });

    // OTel tracing — only active when OTEL_EXPORTER_OTLP_ENDPOINT is set.
    // In dev, start Tempo with: docker compose --profile tempo up tempo
    // then set OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 in .env.local
    if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
      const { NodeSDK } = await import('@opentelemetry/sdk-node');
      const { OTLPTraceExporter } = await import('@opentelemetry/exporter-trace-otlp-http');
      const { HttpInstrumentation } = await import('@opentelemetry/instrumentation-http');
      const { PrismaInstrumentation } = await import('@prisma/instrumentation');

      const sdk = new NodeSDK({
        serviceName: process.env.OTEL_SERVICE_NAME ?? 'ga10-web',
        traceExporter: new OTLPTraceExporter({
          url: `${process.env.OTEL_EXPORTER_OTLP_ENDPOINT}/v1/traces`,
        }),
        instrumentations: [
          new HttpInstrumentation({ ignoreIncomingRequestHook: (req) => req.url === '/api/health' }),
          new PrismaInstrumentation(),
        ],
      });
      sdk.start();
    }

    const { initScheduler } = await import('./src/server/reports/scheduler/cron');
    await initScheduler().catch((err: unknown) => console.error('initScheduler failed:', err));
  }

  if (process.env.NEXT_RUNTIME === 'edge') {
    const { init } = await import('@sentry/nextjs');
    init({
      dsn: process.env.SENTRY_DSN,
      enabled: process.env.NODE_ENV === 'production',
      tracesSampleRate: 0.1,
    });
  }
}

export const onRequestError = Sentry.captureRequestError;
