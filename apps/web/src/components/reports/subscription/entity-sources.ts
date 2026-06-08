export interface EntitySource {
  url: string;          // internal authenticated GET endpoint
  searchParam: string;  // query-string key for the search term
  valueField: string;   // row field stored as the param value (canonical id)
  labelTemplate: string; // human label, e.g. '{firstName} {lastName}'
  emailField?: string;   // row field holding the recipient email (broadcasting delivery)
  responseKey?: string;  // key in the JSON response that holds the rows array (default 'rows')
}

// One place. Add future referenceable entities here — no wizard changes needed.
export const entitySources: Record<string, EntitySource> = {
  beneficiary: {
    url: '/api/beneficiaries',
    searchParam: 'search',
    valueField: 'id',
    labelTemplate: '{firstName} {lastName}',
    emailField: 'email',
    // GET /api/beneficiaries returns { rows: BeneficiaryRow[]; nextCursor?: string; total: number }
    // 'rows' is the default so responseKey is omitted.
  },
  office: {
    // The standalone /api/offices route was removed; offices now live under
    // /api/admin/offices (GET is open to any authenticated user — no admin role).
    url: '/api/admin/offices',
    searchParam: 'search',
    valueField: 'id',
    labelTemplate: '{name}',
    // GET /api/admin/offices returns { rows: OfficeRow[]; nextCursor?: string; total: number }.
  },
};

export function getEntitySource(key: string | undefined): EntitySource | null {
  if (!key) return null;
  return entitySources[key] ?? null;
}

function readPath(row: Record<string, unknown>, path: string): unknown {
  return path.trim().split('.').reduce<unknown>(
    (o, k) => (o != null && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
    row,
  );
}

export function formatEntityLabel(template: string, row: Record<string, unknown>): string {
  return template
    .replace(/\{([^}]+)\}/g, (_, path: string) => {
      const v = readPath(row, path);
      return v != null ? String(v) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export async function searchEntity(source: EntitySource, query: string): Promise<Record<string, unknown>[]> {
  const url = `${source.url}?${source.searchParam}=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return [];
  const data = (await res.json()) as Record<string, unknown> | unknown[];
  const key = source.responseKey ?? 'rows';
  const rows = Array.isArray(data) ? data : ((data as Record<string, unknown>)[key] as unknown[] | undefined) ?? [];
  return rows.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object');
}
