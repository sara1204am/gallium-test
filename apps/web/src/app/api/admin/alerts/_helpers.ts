import { enforce } from '@/server/auth/acl';
import { ForbiddenError } from '@/server/http/errors';

export async function requireAlertPermission(
  roles: string[],
  action: 'read' | 'write',
): Promise<void> {
  const ok = await enforce(roles, 'alert:*', action);
  if (!ok) throw new ForbiddenError('forbidden_alert');
}
