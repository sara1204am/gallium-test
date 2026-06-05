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
import type { SerializedFormDefinition } from '@ga10/shared';
import {
  getAllCachedFormDefinitions,
  getCachedFormDefinition,
} from '@/lib/db/offline-db';
import { selectBackend } from '@/lib/data/selector';

/** Build the PDF/JSON export URL for a response (anchor / window.open). */
export function responsePdfUrl(responseId: string, format: 'pdf' | 'json' = 'pdf'): string {
  return `/api/form-engine/pdf/${encodeURIComponent(responseId)}${format === 'json' ? '?format=json' : ''}`;
}

// ─── Form definition feed (DATA-006 / DATA-010) ──────────────────────────────
// `formDefinition` is a USEFUL read-only-cache entity. Online the active-form
// feed comes from `GET /api/forms/definitions`; offline it is served from the
// dedicated `formDefinitions` Dexie table the sync engine mirrors (keyed by
// `formId`, so it does not use the generic `syncSnapshot` repository path).

async function fetchFormDefinitionsOnline(): Promise<SerializedFormDefinition[]> {
  const res = await fetch('/api/forms/definitions', { credentials: 'include' });
  if (!res.ok) return [];
  const body = (await res.json()) as { items: SerializedFormDefinition[] };
  return body.items;
}

/** List active form definitions — online via the feed, offline via the cache. */
export async function listFormDefinitions(): Promise<SerializedFormDefinition[]> {
  if (selectBackend() === 'offline') {
    const rows = await getAllCachedFormDefinitions();
    return rows.map((r) => r.definition);
  }
  return fetchFormDefinitionsOnline();
}

/** Resolve one form definition by its `formId` — online via the feed, offline
 *  via the dedicated cache. Returns null when the form is not cached offline. */
export async function getFormDefinition(
  formId: string,
): Promise<SerializedFormDefinition | null> {
  if (selectBackend() === 'offline') {
    const cached = await getCachedFormDefinition(formId);
    return cached?.definition ?? null;
  }
  const items = await fetchFormDefinitionsOnline();
  return items.find((d) => d.formId === formId) ?? null;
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
