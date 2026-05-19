// Pagination constants — used across client and server code for consistency.
// These defaults are used in API schemas, repositories, and UI components.

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;
export const MAX_SYNC_PAGE_SIZE = 500;

// Per-entity defaults (override MAX_PAGE_SIZE if needed for specific APIs)
export const PAGINATION_DEFAULTS = {
  beneficiary: { defaultSize: 25, maxSize: 100 },
  office: { defaultSize: 25, maxSize: 100 },
  catalog: { defaultSize: 25, maxSize: 100 },
  dms: { defaultSize: 50, maxSize: 100 },
  consent: { defaultSize: 50, maxSize: 100 },
  library: { defaultSize: 50, maxSize: 100 },
  reportDefinition: { defaultSize: 25, maxSize: 100 },
  addressBook: { defaultSize: 50, maxSize: 100 },
  sync: { defaultSize: 200, maxSize: 500 },
} as const;
