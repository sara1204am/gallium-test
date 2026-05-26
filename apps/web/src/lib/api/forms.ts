// Runtime forms — client-side API module.
//
// The legacy `/forms` runtime UI was removed in the form-engine redesign. End
// users fill published forms via the public token surface (`/f/[token]`) and
// the beneficiary assignment flow; admins browse responses from the Form
// Engine Workbench. As a result, this client module no longer wraps the old
// per-form `list` / `getForm` / `listResponses` endpoints — those were
// deleted from `/api/forms/*`.
//
// What stays:
//   - `responsePdfUrl`: builds the PDF/JSON export URL for a response. The
//     Form Engine PDF endpoint (`/api/form-engine/pdf/[responseId]`) is the
//     single source of truth for response export.
//   - Re-exported renderer/runtime wrappers over the Form Engine resolver +
//     draft + submit endpoints. The public token flow (`/f/[token]`) and any
//     internal admin previews use these.
//
// CLIENT FILE: imports nothing from `src/server/*`. Renderer/runtime wrappers
// live in `@/lib/api/form-engine`.

/** Build the PDF/JSON export URL for a response (anchor / window.open). */
export function responsePdfUrl(responseId: string, format: 'pdf' | 'json' = 'pdf'): string {
  return `/api/form-engine/pdf/${encodeURIComponent(responseId)}${format === 'json' ? '?format=json' : ''}`;
}

// ─── Renderer / runtime wrappers (`/api/form-engine/*`) ──────────────────────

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
