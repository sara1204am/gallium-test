export interface SystemContext {
  currentUser: {
    id: string;
    name: string;
    email: string;
    role?: string;
  };
  currentDate: Date;
  reportId?: string;
  reportHash?: string;
  verifyUrl?: string;
  page?: number;
  totalPages?: number;
}

// Resolves {{variable}} tokens in a template string against the system context and dataset
export function resolveTokens(
  template: string,
  ctx: SystemContext,
  data: Record<string, unknown> = {},
): string {
  return template.replace(/\{\{([^}]+)\}\}/g, (_match, token: string) => {
    const key = token.trim();
    // System variables
    switch (key) {
      case 'currentUser.id':    return ctx.currentUser.id;
      case 'currentUser.name':  return ctx.currentUser.name;
      case 'currentUser.email': return ctx.currentUser.email;
      case 'currentUser.role':  return ctx.currentUser.role ?? '';
      case 'currentDate':       return ctx.currentDate.toISOString();
      case 'reportId':          return ctx.reportId ?? '';
      case 'reportHash':        return ctx.reportHash ?? '';
      case 'verifyUrl':         return ctx.verifyUrl ?? '';
      case 'page':              return String(ctx.page ?? 1);
      case 'totalPages':        return String(ctx.totalPages ?? 1);
    }
    // Dataset lookup: 'persona.nombre' → data.persona.nombre
    const val = key.split('.').reduce<unknown>(
      (obj, k) => obj != null && typeof obj === 'object' ? (obj as Record<string, unknown>)[k] : undefined,
      data,
    );
    return val != null ? String(val) : '';
  });
}

// System tokens recognised by resolveSystemTokens / resolveTokens.
const SYSTEM_TOKEN_KEYS = new Set([
  'currentUser.id', 'currentUser.name', 'currentUser.email', 'currentUser.role',
  'currentDate', 'reportId', 'reportHash', 'verifyUrl', 'page', 'totalPages',
]);

/**
 * Resolve ONLY system `{{token}}`s (currentUser.*, currentDate, reportId,
 * reportHash, verifyUrl, page, totalPages) against the system context, leaving
 * every other `{{token}}` untouched (finding P1-5). Used by the render pre-pass
 * to bake system values into element props while leaving per-row data bindings
 * (e.g. `{{beneficiary.name}}`) for the renderer to fill from each datasource row.
 */
export function resolveSystemTokens(template: string, ctx: SystemContext): string {
  return template.replace(/\{\{([^}]+)\}\}/g, (match, token: string) => {
    const key = token.trim();
    if (!SYSTEM_TOKEN_KEYS.has(key)) return match; // leave data tokens intact
    switch (key) {
      case 'currentUser.id':    return ctx.currentUser.id;
      case 'currentUser.name':  return ctx.currentUser.name;
      case 'currentUser.email': return ctx.currentUser.email;
      case 'currentUser.role':  return ctx.currentUser.role ?? '';
      case 'currentDate':       return ctx.currentDate.toISOString();
      case 'reportId':          return ctx.reportId ?? '';
      case 'reportHash':        return ctx.reportHash ?? '';
      case 'verifyUrl':         return ctx.verifyUrl ?? '';
      case 'page':              return String(ctx.page ?? 1);
      case 'totalPages':        return String(ctx.totalPages ?? 1);
      default:                  return match;
    }
  });
}

// Built-in aggregation functions over flat arrays in the dataset
export function builtinAggregate(
  fn: 'COUNT' | 'SUM' | 'AVG' | 'MIN' | 'MAX',
  rows: Record<string, unknown>[],
  field: string,
): number {
  const values = rows
    .map((r) => r[field])
    .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));

  switch (fn) {
    case 'COUNT': return rows.length;
    case 'SUM':   return values.reduce((acc, v) => acc + v, 0);
    case 'AVG':   return values.length > 0 ? values.reduce((acc, v) => acc + v, 0) / values.length : 0;
    case 'MIN':   return values.length > 0 ? Math.min(...values) : 0;
    case 'MAX':   return values.length > 0 ? Math.max(...values) : 0;
  }
}

export function buildVerifyUrl(hash: string): string {
  const base = process.env.REPORT_VERIFY_BASE_URL ?? '';
  return base ? `${base}/verify/${hash}` : `/verify/${hash}`;
}
