/**
 * Recursive dot-notation flattener for next-intl JSON message trees.
 *
 * Input:  { auth: { login: { title: "Sign in" } } }
 * Output: { "auth.login.title": "Sign in" }
 *
 * ICU strings are preserved as-is — only the object structure is flattened.
 * Arrays at any depth are stringified via JSON.stringify and kept as a single
 * leaf to match next-intl's runtime behavior (it stringifies arrays the same
 * way when looking up a key).
 */
export type NestedMessages = { [key: string]: string | NestedMessages | string[] };

export function flattenKeys(
  tree: NestedMessages,
  prefix = '',
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      out[fullKey] = value;
    } else if (Array.isArray(value)) {
      // Preserve arrays as JSON strings — next-intl messages occasionally
      // include them and this round-trips losslessly when paired with
      // unflattenKeys (which will detect and parse on the way out).
      out[fullKey] = JSON.stringify(value);
    } else if (value && typeof value === 'object') {
      Object.assign(out, flattenKeys(value as NestedMessages, fullKey));
    }
  }
  return out;
}
