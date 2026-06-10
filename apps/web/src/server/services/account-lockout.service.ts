// Portal v2 — account lockout (spec §3.15.37, §4.3).
//
//   5 failed logins within 15 minutes  →  lockedUntil = now + 30min
//                                          + lockout-alert email + audit log.
//   Auto-unlock is implicit: a lock simply expires once `lockedUntil` passes
//   (login resets the counter on the next success). `withPortalAuth` and the
//   login service both treat `lockedUntil <= now` as unlocked.
//
// This service owns ONLY the lockout decision + side-effects; the login service
// calls into it on each failed attempt and reads the resulting state.
import type { RequestContext } from '../http/context';
import {
  recordFailedLogin,
  setLockout,
  type PortalAuthBeneficiary,
} from '../repositories/portal-auth.repository';
import { emailQueue } from '../queues/email.queue';
import { entityAuditQueue } from '../queues/entity-audit.queue';
import { renderPortalAccountLocked } from '../mailer/templates/portal-account-locked';
import { env } from '../env';
import type { PortalLocale } from '@ga10/shared';
import { PORTAL_LOCALES } from '@ga10/shared';

export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOCKOUT_DURATION_MS = 30 * 60 * 1000;
export const LOCKOUT_DURATION_MIN = 30;

function toLocale(value: string | null): PortalLocale {
  return (PORTAL_LOCALES as readonly string[]).includes(value ?? '')
    ? (value as PortalLocale)
    : 'en';
}

export interface LockoutResult {
  locked: boolean;
  lockedUntil: Date | null;
}

/** True when the beneficiary is currently within an active lock window. */
export function isLocked(b: Pick<PortalAuthBeneficiary, 'lockedUntil'>): boolean {
  return b.lockedUntil !== null && b.lockedUntil.getTime() > Date.now();
}

/**
 * Register one failed login. Counts attempts inside a rolling 15-minute window;
 * the 5th trips the lock. Returns whether the account is now locked.
 */
export async function registerFailedLogin(
  ctx: RequestContext,
  beneficiary: PortalAuthBeneficiary,
): Promise<LockoutResult> {
  const now = Date.now();
  const withinWindow =
    beneficiary.lastFailedLoginAt !== null &&
    now - beneficiary.lastFailedLoginAt.getTime() <= LOCKOUT_WINDOW_MS;

  // Reset the counter once the window has elapsed since the last failure.
  const nextCount = withinWindow ? beneficiary.failedLoginCount + 1 : 1;
  await recordFailedLogin(ctx.prisma, beneficiary.id, nextCount);

  if (nextCount < LOCKOUT_THRESHOLD) {
    return { locked: false, lockedUntil: null };
  }

  const lockedUntil = new Date(now + LOCKOUT_DURATION_MS);
  await setLockout(ctx.prisma, beneficiary.id, lockedUntil);
  await sendLockoutSideEffects(ctx, beneficiary);
  return { locked: true, lockedUntil };
}

async function sendLockoutSideEffects(
  ctx: RequestContext,
  beneficiary: PortalAuthBeneficiary,
): Promise<void> {
  // Audit (best-effort; never block the auth response).
  try {
    await entityAuditQueue.add('audit', {
      model: 'beneficiary',
      entityId: beneficiary.id,
      operation: 'update',
      userId: null,
      diffJson: { event: 'portal_account_locked', lockMinutes: LOCKOUT_DURATION_MIN },
    });
  } catch (err) {
    ctx.logger.warn({ err, beneficiaryId: beneficiary.id }, 'lockout: audit enqueue failed');
  }

  if (!beneficiary.email) return;
  const mail = renderPortalAccountLocked({
    firstName: beneficiary.firstName,
    lockMinutes: LOCKOUT_DURATION_MIN,
    forgotPasswordUrl: `${env.NEXT_PUBLIC_APP_URL}/portal/forgot-password`,
    locale: toLocale(beneficiary.preferredLanguage),
  });
  try {
    await emailQueue.add('send', { to: beneficiary.email, ...mail });
  } catch (err) {
    ctx.logger.warn({ err, beneficiaryId: beneficiary.id }, 'lockout: email enqueue failed');
  }
}
