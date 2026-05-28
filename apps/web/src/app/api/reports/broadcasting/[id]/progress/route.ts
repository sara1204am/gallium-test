import { type NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/server/http/with-auth';
import { UnauthorizedError } from '@/server/http/errors';
import { redis } from '@/server/redis';
import { prisma } from '@/server/prisma';
import IORedis from 'ioredis';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  routeCtx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    await requireAuth(req);
  } catch {
    throw new UnauthorizedError('token_missing');
  }

  const { id } = await routeCtx.params;

  const broadcasting = await prisma.broadcasting.findUnique({
    where: { id },
    select: { id: true, status: true, sentCount: true, failedCount: true, totalCount: true },
  });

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
          done: broadcasting.status === 'done' || broadcasting.status === 'cancelled',
        })}\n\n`;
        controller.enqueue(encoder.encode(event));
      }

      if (!broadcasting || broadcasting.status === 'done' || broadcasting.status === 'cancelled') {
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
}
