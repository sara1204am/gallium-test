// Form Engine — DocsModal shared types.

import type { ReactNode } from 'react';

export type DocsTopic =
  | 'gettingStarted'
  | 'fieldTypes'
  | 'expressions'
  | 'catalogs'
  | 'aiTools'
  | 'publishing';

export interface DocsModalProps {
  /** Whether the modal is visible. */
  open: boolean;
  /** Which article to render. */
  topic: DocsTopic;
  /** Called when the user closes the modal (× / Escape / mask). */
  onClose: () => void;
}

/** A `next-intl` translate function scoped to `formEngine.docs.articles`. */
export type ArticleTranslate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

export interface SectionSpec {
  id: string;
  icon: string;
  title: string;
  step?: number;
  content: ReactNode;
}

export interface TocEntry {
  id: string;
  label: string;
  icon: string;
}

export const TOPIC_ICONS: Record<DocsTopic, string> = {
  gettingStarted: 'pi pi-book',
  fieldTypes: 'pi pi-th-large',
  expressions: 'pi pi-code',
  catalogs: 'pi pi-tags',
  aiTools: 'pi pi-sparkles',
  publishing: 'pi pi-cloud-upload',
};
