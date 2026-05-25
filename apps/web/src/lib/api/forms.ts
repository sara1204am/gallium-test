// Runtime forms — client-side API module (Phase 2d).
//
// The end-user runtime forms surface (render a published form, autosave a
// draft, submit a response, browse responses) is served TODAY exclusively by
// the Form Engine runtime endpoints under `/api/form-engine/*`:
//
//   - GET   /api/form-engine/resolve/:formId   → schema + catalogs + i18n + values
//   - GET   /api/form-engine/draft/:formId     → resume the latest saved draft
//   - PATCH /api/form-engine/draft/:formId     → autosave a partial draft
//   - POST  /api/form-engine/submit            → final submission
//
// Those wrappers live in `./form-engine` (`resolveForm`, `getDraft`,
// `saveDraft`, `submitForm`). This module re-exports them under runtime-flavored
// names so renderer/runtime UI can import a single, intent-named surface.
//
// ─────────────────────────────────────────────────────────────────────────────
// PHASE 7 (deferred): the dedicated runtime `/api/forms/*` route table — public
// form listing, per-form response browsing (`GET /api/forms`,
// `GET /api/forms/:id`, `GET/POST /api/forms/:id/responses`), and the public
// (unauthenticated) embed surface — does NOT exist on this branch yet. When
// Phase 7 lands those Route Handlers, add their typed wrappers here (mirror the
// `call<T>()` + CSRF pattern from `./form-engine`). No wrappers are added for
// them today because there is no endpoint to call.
//
// CLIENT FILE: imports nothing from `src/server/*`.

export {
  resolveForm,
  getDraft,
  saveDraft,
  submitForm,
} from './form-engine';

export type {
  ResolverPayload,
  ResolvedCatalogOption,
  DraftPayload,
  SubmitResult,
} from './form-engine';
