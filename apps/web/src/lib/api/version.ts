// Client helpers for the platform version.
import { APP_VERSION, BUILD_DATE, GIT_COMMIT } from '@/lib/version.generated';

/** Version baked into THIS client bundle at build time. */
export const BUNDLE_VERSION = APP_VERSION;

/** ISO timestamp of when THIS bundle was built (empty string if unavailable). */
export const BUNDLE_BUILD_DATE = BUILD_DATE;

/** Short git commit THIS bundle was built from ('dev' outside CI). */
export const BUNDLE_COMMIT = GIT_COMMIT;

/**
 * Fetch the version the SERVER is currently running (public `/api/version`).
 * Useful to detect a deployed update vs the loaded bundle (e.g. to prompt a
 * reload). Returns null on any error. No auth — the endpoint is public.
 */
export async function getServerVersion(signal?: AbortSignal): Promise<string | null> {
  try {
    const res = await fetch('/api/version', { credentials: 'include', signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: string };
    return data.version ?? null;
  } catch {
    return null;
  }
}
