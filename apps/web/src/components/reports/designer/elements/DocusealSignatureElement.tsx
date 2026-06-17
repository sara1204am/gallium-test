'use client';
import React from 'react';
import { useTranslations } from 'next-intl';
import type { CanvasElement } from '@ga10/shared';

interface DocusealSignatureElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

// Visual placeholder for the interactive signature field. It renders a dashed box
// (matching where the inline signing panel overlays its "Sign here" capture on the
// generated PDF). It carries no data of its own — the signer's name comes from the
// user who signs the report; only the role is authored here.
// NOTE: the component/file name keeps its legacy `Docuseal` prefix (renaming is
// tracked separately); it is wired to the native signature-field, not DocuSeal.
export const DocusealSignatureElement = React.memo(function DocusealSignatureElement({
  element,
}: DocusealSignatureElementProps) {
  const t = useTranslations('reports.designer.elements');
  const props = element.props as { signerRole?: string };

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        border: '1.5px dashed #ef4444',
        borderRadius: 4,
        background: 'rgba(239, 68, 68, 0.04)',
        color: '#b91c1c',
        padding: 6,
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
        <i className="pi pi-verified" aria-hidden="true" />
        {t('docusealSignatureLabel')}
      </span>
      {props.signerRole ? (
        <span style={{ fontSize: 10, color: '#9ca3af' }}>{props.signerRole}</span>
      ) : (
        <span style={{ fontSize: 9, fontStyle: 'italic', color: '#9ca3af' }}>{t('docusealSignatureHint')}</span>
      )}
    </div>
  );
});
