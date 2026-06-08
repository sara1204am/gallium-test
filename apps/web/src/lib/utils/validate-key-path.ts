/**
 * FR-10 key-path validator.
 *
 * Valid characters: `[a-zA-Z0-9._-]+`. Anything else (spaces, unicode,
 * slashes, brackets, etc.) is rejected.
 *
 * Mirrors the constant defined in `src/server/services/translations/_helpers.ts`
 * — kept in `src/lib/utils/` so the client-side primitives can re-use it
 * without crossing the server boundary.
 */
export const KEY_PATH_REGEX = /^[a-zA-Z0-9._-]+$/;

export function validateKeyPath(keyPath: string): boolean {
  if (typeof keyPath !== 'string' || keyPath.length === 0) return false;
  return KEY_PATH_REGEX.test(keyPath);
}
