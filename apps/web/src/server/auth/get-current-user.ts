import 'server-only';
import { cookies } from 'next/headers';
import { prisma } from '../prisma';
import { findByIdSafe } from '../repositories/user.repository';
import { COOKIE_NAMES } from './cookies';
import { verifyAccessToken } from './jwt';

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof findByIdSafe>>>;

/**
 * Server-only helper to resolve the authenticated user for RSC auth gates.
 * Verifies the access-token JWT signature (the middleware only checks cookie
 * presence) and loads the safe user row. Returns `null` when there is no valid
 * session — callers should redirect to `/login`.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(COOKIE_NAMES.access)?.value;
  if (!token) return null;
  try {
    const claims = await verifyAccessToken(token);
    return await findByIdSafe(prisma, claims.sub);
  } catch {
    return null;
  }
}
