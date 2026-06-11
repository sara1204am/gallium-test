// Modal Forms — shared TypeScript types (the route-modal contract).
//
// Produced by UX-0 (Modal Forms foundation, Wave 0). `RouteModalProps` is the
// Wave-1 contract every `@modal/(.)…` route interceptor codes against: the
// `<RouteModal>` shell (MF-1) and the per-entity modal route renderers (MF-2)
// all import from here.

import type { ReactNode } from 'react';

/** Size presets for `<RouteModal>`. */
export type RouteModalSize = 'sm' | 'md' | 'lg' | 'fullscreen';

/**
 * Props for the shared `<RouteModal>` shell that wraps every intercepted
 * add/edit form route.
 */
export interface RouteModalProps {
  /** next-intl key for the modal title (resolved via `useTranslations()`). */
  titleKey: string;
  /** Size preset; defaults to `'md'`. */
  size?: RouteModalSize;
  /** The shared, chrome-agnostic form body. */
  children: ReactNode;
  /**
   * Whether the hosted form has unsaved changes. When `true`, closing the
   * modal triggers the discard-changes guard. Wired from RHF `formState.isDirty`.
   */
  isDirty?: boolean;
  /**
   * Optional static footer (e.g. the form's action buttons). Rendered pinned by
   * the dialog so only the content scrolls. When omitted, the body supplies its
   * own actions inline (legacy behaviour).
   */
  footer?: ReactNode;
}
