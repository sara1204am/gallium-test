'use client';

import { useTranslations } from 'next-intl';
import type { Citation } from './types';

export function CitationList({ citations }: { citations?: Citation[] }) {
  const t = useTranslations('aiAssistant');
  if (!citations || citations.length === 0) return null;
  return (
    <div className="ai-cites">
      <span className="ai-cites-label">{t('citations.label')}</span>
      {citations.map((c, i) => (
        // Non-navigating placeholder in this build; production wires the RAG anchor.
        // biome-ignore lint/suspicious/noArrayIndexKey: citation list is static per message, never reordered.
        <button key={`${i}-${c.title}`} type="button" className="ai-cite">
          <span className="ai-cite-num">{i + 1}</span>
          <span className="ai-cite-title">{c.title}</span>
          <i className="pi pi-external-link" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
