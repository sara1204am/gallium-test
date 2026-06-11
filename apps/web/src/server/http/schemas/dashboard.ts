// Zod schemas for the Dashboards API. The canonical schemas live in
// `@ga10/shared` (client + server share them); this module re-exports the
// request-body subset the Route Handlers parse, so handlers import their
// validators from a single `@/server/http/schemas/dashboard` path (matching the
// `schemas/<module>.ts` convention used by the other API routes).
export {
  dashboardCreateSchema,
  dashboardPatchSchema,
  reorderSchema,
  type DashboardCreateSchemaType,
  type DashboardPatchSchemaType,
  type ReorderSchemaType,
} from '@ga10/shared';
