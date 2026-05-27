/**
 * Inverse of `flattenKeys` — turns a dot-notation flat map into a nested
 * next-intl-compatible tree.
 *
 * Input:  { "auth.login.title": "Sign in" }
 * Output: { auth: { login: { title: "Sign in" } } }
 *
 * Values that look like serialized arrays (start with `[`) are JSON.parsed
 * back, matching the round-trip done by `flattenKeys`.
 */
export type NestedMessages = { [key: string]: string | NestedMessages | string[] };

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
      if (!next || typeof next === 'string' || Array.isArray(next)) {
        const created: NestedMessages = {};
        cursor[segment] = created;
        cursor = created;
      } else {
        cursor = next;
      }
    }
    const leaf = parts[parts.length - 1] as string;
    cursor[leaf] = maybeParseArray(value);
  }
  return out;
}
