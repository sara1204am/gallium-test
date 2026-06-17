import os from 'node:os';
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';

export interface InfraMetrics {
  cpu: { cores: number; loadAvg1: number; loadAvg5: number; loadAvg15: number };
  memory: { totalMb: number; freeMb: number; usedMb: number; usedPct: number };
  process: { rssMb: number; uptimeSec: number };
  hostUptimeSec: number;
}

export async function infraMetricsService(ctx: RequestContext): Promise<InfraMetrics> {
  if (!(await enforce(ctx.user?.roles ?? [], 'admin:*', 'read'))) throw new ForbiddenError('admin_read_denied');

  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  const [l1 = 0, l5 = 0, l15 = 0] = os.loadavg();
  const mb = (n: number) => Math.round(n / 1024 / 1024);

  return {
    cpu: { cores: os.cpus().length, loadAvg1: +l1.toFixed(2), loadAvg5: +l5.toFixed(2), loadAvg15: +l15.toFixed(2) },
    memory: { totalMb: mb(total), freeMb: mb(free), usedMb: mb(used), usedPct: Math.round((used / total) * 100) },
    process: { rssMb: mb(process.memoryUsage().rss), uptimeSec: Math.round(process.uptime()) },
    hostUptimeSec: Math.round(os.uptime()),
  };
}
