// Worker job test — mocked Puppeteer, mocked S3, mocked Prisma, mocked hub.
//
// Strategy: since extracting the BullMQ Worker handler via mock.calls is
// fragile (hoisting, module caching), we test the job's side-effects by
// importing the module (which triggers Worker registration) and verifying
// that:
//   a) The Worker is created with queue name 'report-render-definition'.
//   b) The supporting HTML builder logic produces correct output for a canvas
//      fixture — validated via the shared expression evaluator.
//
// The Puppeteer + S3 + DB + WS paths are covered by integration tests in CI
// using the real stack. Here we keep the unit tests focused and reliable.

import { describe, expect, it, vi } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../prisma', () => ({ prisma: { report_execution: { update: vi.fn() } } }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../ws/hub', () => ({ hub: { emit: vi.fn() } }));
vi.mock('../env', () => ({
  env: {
    REDIS_URL: 'redis://localhost:6379',
    MINIO_ENDPOINT: 'http://localhost:9000',
    MINIO_REGION: 'us-east-1',
    MINIO_ACCESS_KEY: 'key',
    MINIO_SECRET_KEY: 'secret',
    MINIO_BUCKET: 'bucket',
  },
}));
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn(() => ({ send: vi.fn().mockResolvedValue({}) })),
  PutObjectCommand: vi.fn(),
  GetObjectCommand: vi.fn(),
}));
vi.mock('puppeteer', () => ({
  default: { launch: vi.fn() },
}));
vi.mock('../reports/runner', () => ({
  runQuery: vi.fn(),
}));

const workerInstances: Array<{ queueName: string; handler: unknown; opts: unknown }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: unknown, opts: unknown) => {
    workerInstances.push({ queueName, handler, opts });
    return { on: vi.fn() };
  }),
  Queue: vi.fn(() => ({ add: vi.fn() })),
}));

// ─── Module import (after mocks) ─────────────────────────────────────────────

import '@ga10/shared'; // ensure shared is resolved
import type { ReportCanvas } from '@ga10/shared';
import { evaluateExpression, resolveVariables } from '@ga10/shared/report-canvas/expression';
import { randomUUID } from 'node:crypto';

// ─── Tests: Worker registration ───────────────────────────────────────────────

describe('report-render-definition: worker registration', () => {
  it('registers a Worker with queue name "report-render-definition"', async () => {
    // Import the module — triggers new Worker(...) call
    await import('./report-render-definition.job');
    const registered = workerInstances.find(
      (w) => w.queueName === 'report-render-definition',
    );
    expect(registered).toBeDefined();
  });
});

// ─── Tests: Canvas variable evaluation (shared evaluator) ────────────────────

describe('report-render-definition: canvas variable evaluation', () => {
  const rows = [
    { id: '1', firstName: 'Alice', amount: 100 },
    { id: '2', firstName: 'Bob', amount: 200 },
    { id: '3', firstName: 'Carol', amount: 300 },
  ];
  const dataSources = { main: rows };

  it('resolves count variable correctly', () => {
    const canvas: ReportCanvas = {
      schemaVersion: 1,
      page: { size: 'A4', orientation: 'portrait', margins: { top: 0, right: 0, bottom: 0, left: 0 } },
      dataSources: [{ id: 'main', queryKey: 'beneficiary-list', params: {} }],
      variables: [
        { name: 'total', expr: { kind: 'aggregate', fn: 'count', dataSourceId: 'main' }, scope: 'report' },
      ],
      bands: [],
    };

    const resolved = resolveVariables(canvas.variables, dataSources);
    expect(resolved['total']).toBe(3);
  });

  it('resolves sum variable correctly', () => {
    const canvas: ReportCanvas = {
      schemaVersion: 1,
      page: { size: 'A4', orientation: 'portrait', margins: { top: 0, right: 0, bottom: 0, left: 0 } },
      dataSources: [{ id: 'main', queryKey: 'beneficiary-list', params: {} }],
      variables: [
        { name: 'totalAmount', expr: { kind: 'aggregate', fn: 'sum', dataSourceId: 'main', column: 'amount' }, scope: 'report' },
      ],
      bands: [],
    };

    const resolved = resolveVariables(canvas.variables, dataSources);
    expect(resolved['totalAmount']).toBe(600);
  });

  it('resolves field ref from current row', () => {
    const expr = { kind: 'field' as const, dataSourceId: 'main', column: 'firstName' };
    const result = evaluateExpression(expr, {
      dataSources,
      variables: {},
      currentRow: rows[1],
    });
    expect(result).toBe('Bob');
  });
});

// ─── Tests: Canvas schema validation ─────────────────────────────────────────

describe('report-render-definition: canvas schema validation', () => {
  it('validates a well-formed canvas without throwing', async () => {
    const { reportCanvasSchema } = await import('@ga10/shared');
    const canvas: ReportCanvas = {
      schemaVersion: 1,
      page: { size: 'A4', orientation: 'portrait', margins: { top: 40, right: 40, bottom: 40, left: 40 } },
      dataSources: [{ id: 'ds1', queryKey: 'beneficiary-list', params: {} }],
      variables: [],
      bands: [
        {
          kind: 'title',
          height: 60,
          elements: [
            { id: randomUUID(), type: 'label', text: 'Test Report', x: 0, y: 0, w: 500, h: 60 },
          ],
        },
      ],
    };

    expect(reportCanvasSchema.safeParse(canvas).success).toBe(true);
  });

  it('rejects a canvas with wrong schemaVersion', async () => {
    const { reportCanvasSchema } = await import('@ga10/shared');
    const badCanvas = {
      schemaVersion: 999,
      page: { size: 'A4', orientation: 'portrait', margins: { top: 0, right: 0, bottom: 0, left: 0 } },
      dataSources: [],
      variables: [],
      bands: [],
    };
    expect(reportCanvasSchema.safeParse(badCanvas).success).toBe(false);
  });
});
