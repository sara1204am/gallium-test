/**
 * Inverse of `flattenKeys` — turns a dot-notation flat map into a nested
 * next-intl-compatible tree.
 *
 * Input:  { "auth.login.title": "Sign in" }
 * Output: { auth: { login: { title: "Sign in" } } }
 *
 * Values that look like serialized arrays (start with `[`) are JSON.parsed
 * back, matching the round-trip done by `flattenKeys`.
 *
 * Collisions — where a key path tries to overwrite a non-leaf node or assign
 * two leaves to the same path — throw `KeyCollisionError`. This matches the
 * import wizard's "key conflict" gate (FR-IMPORT-04).
 */
export type NestedMessages = { [key: string]: string | NestedMessages | string[] };

export class KeyCollisionError extends Error {
  readonly keyPath: string;
  readonly reason: 'leaf-vs-branch' | 'duplicate-leaf';
  constructor(keyPath: string, reason: 'leaf-vs-branch' | 'duplicate-leaf') {
    super(`Key collision at "${keyPath}" (${reason})`);
    this.name = 'KeyCollisionError';
    this.keyPath = keyPath;
    this.reason = reason;
  }
}

function maybeParseArray(value: string): string | string[] {
  if (value.length === 0 || value[0] !== '[') return value;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed as string[];
    }
    return value;
  } catch {
    return value;
  }
}

export function unflattenKeys(flat: Record<string, string>): NestedMessages {
  const out: NestedMessages = {};
  for (const [keyPath, value] of Object.entries(flat)) {
    const parts = keyPath.split('.');
    let cursor: NestedMessages = out;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const segment = parts[i] as string;
      const next = cursor[segment];
      if (next === undefined) {
        const created: NestedMessages = {};
        cursor[segment] = created;
        cursor = created;
      } else if (typeof next === 'string' || Array.isArray(next)) {
        // We previously parked a leaf at this path; a later key wants to nest
        // beneath it. That is a structural collision.
        throw new KeyCollisionError(parts.slice(0, i + 1).join('.'), 'leaf-vs-branch');
      } else {
        cursor = next;
      }
    }
    const leaf = parts[parts.length - 1] as string;
    if (Object.prototype.hasOwnProperty.call(cursor, leaf)) {
      const existing = cursor[leaf];
      if (typeof existing === 'object' && !Array.isArray(existing)) {
        throw new KeyCollisionError(keyPath, 'leaf-vs-branch');
      }
      throw new KeyCollisionError(keyPath, 'duplicate-leaf');
    }
    cursor[leaf] = maybeParseArray(value);
  }
  return out;
}
