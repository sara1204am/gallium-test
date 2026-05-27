import { enforce } from '@/server/auth/acl';
import { ForbiddenError } from '@/server/http/errors';

export async function requireBugReportPermission(
  roles: string[],
  action: 'read' | 'write',
): Promise<void> {
  const ok = await enforce(roles, 'bug-report:*', action);
  if (!ok) throw new ForbiddenError('forbidden_bug_report');
}
