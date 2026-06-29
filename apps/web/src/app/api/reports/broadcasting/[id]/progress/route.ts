import { NextResponse } from 'next/server';
import { ROLES } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { getBroadcastProgress } from '@/server/services/report-broadcasting.service';
import IORedis from 'ioredis';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// SSE stream of a broadcast's live progress. Role-gated to report admins — same
// as GET /broadcasting/[id] — instead of the previous bare requireAuth, which let
// any authenticated editor/viewer/auditor stream another broadcast's sent/failed
// counts (RPT-P2-003). super_admin passes via the withAuth hard bypass.
export const GET = withAuth<{ id: string }>(async ({ req, params }) => {
  const { id } = await params;

  const broadcasting = await getBroadcastProgress(id);

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      // Send current state immediately
      if (broadcasting) {
        const event = `data: ${JSON.stringify({
          broadcastId: id,
          sentCount: broadcasting.sentCount,
          failedCount: broadcasting.failedCount,
          totalCount: broadcasting.totalCount,
          done: ['done', 'cancelled', 'failed'].includes(broadcasting.status),
        })}\n\n`;
        controller.enqueue(encoder.encode(event));
      }

      if (!broadcasting || ['done', 'cancelled', 'failed'].includes(broadcasting.status)) {
        controller.close();
        return;
      }

      // Subscribe to Redis pub/sub for progress updates
      // Create a separate subscriber connection (cannot use the main redis for both pub and sub)
      const subscriber = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379');
      const channel = `broadcast:${id}`;

      const cleanup = () => {
        subscriber.unsubscribe(channel).catch(() => undefined);
        subscriber.disconnect();
      };

      req.signal.addEventListener('abort', () => {
        cleanup();
        controller.close();
      });

      await subscriber.subscribe(channel);
      subscriber.on('message', (_chan: string, message: string) => {
        try {
          const payload = JSON.parse(message) as {
            sentCount: number;
            failedCount: number;
            totalCount: number;
            done: boolean;
          };
          const event = `data: ${JSON.stringify(payload)}\n\n`;
          controller.enqueue(encoder.encode(event));

          if (payload.done) {
            cleanup();
            controller.close();
          }
        } catch {
          // ignore malformed messages
        }
      });

      subscriber.on('error', () => {
        cleanup();
        controller.close();
      });
    },
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}, { csrf: false, roles: [ROLES.ADMIN, ROLES.SUPER_ADMIN] });
