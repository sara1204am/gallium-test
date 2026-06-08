export type FieldDiff = { from: unknown; to: unknown };

export function computeRowDiff(
  beforeJson: Record<string, unknown> | null | undefined,
  afterJson: Record<string, unknown>,
): Record<string, FieldDiff> {
  const diff: Record<string, FieldDiff> = {};
  const before = beforeJson ?? {};

  const keys = new Set<string>([
    ...Object.keys(before),
    ...Object.keys(afterJson),
  ]);

  for (const key of keys) {
    if (key === 'updatedAt' || key === 'version') continue;
    const from = before[key];
    const to = afterJson[key];
    if (!deepEqual(from, to)) {
      diff[key] = { from, to };
    }
  }

  return diff;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = new Set<string>([...Object.keys(ao), ...Object.keys(bo)]);
  for (const k of keys) {
    if (!deepEqual(ao[k], bo[k])) return false;
  }
  return true;
}
