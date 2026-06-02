'use client';
import React from 'react';
import { useTranslations } from 'next-intl';
import type { CanvasElement } from '@ga10/shared';

interface SignatureElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

export const SignatureElement = React.memo(function SignatureElement({ element, mockData = {} }: SignatureElementProps) {
  const t = useTranslations('reports.designer.elements');
  const props = element.props as {
    signerName?: string;
    signerRole?: string;
    showDate?: boolean;
    showCert?: boolean;
    signedAt?: string;
    certName?: string;
  };

  const name = props.signerName ?? (element.binding ? String(mockData[element.binding] ?? t('signerNamePlaceholder')) : t('signerNamePlaceholder'));
  const isSigned = Boolean(props.signedAt);

  return (
    <div
      style={{
        width: '100%', height: '100%',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'flex-end',
        padding: '8px 16px', boxSizing: 'border-box',
        fontSize: element.style?.fontSize ?? 11,
      }}
    >
      {/* Signature area */}
      <div
        style={{
          width: '80%',
          borderBottom: isSigned ? '2px solid #000' : '1px dashed var(--color-border, #e5e7eb)',
          marginBottom: 4,
          minHeight: 32,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          paddingBottom: 2,
          color: 'var(--color-text-secondary)',
          fontSize: 10,
        }}
      >
        {!isSigned && (
          <span style={{ fontStyle: 'italic', color: 'var(--color-text-secondary, #9ca3af)' }}>
            {t('signaturePending')}
          </span>
        )}
        {isSigned && props.certName && (
          <span style={{ fontSize: 9, color: 'var(--color-text-secondary)' }}>
            <i className="pi pi-verified" style={{ marginRight: 3 }} />
            {props.certName}
          </span>
        )}
      </div>

      <div style={{ textAlign: 'center' }}>
        <div style={{ fontWeight: 600 }}>{name}</div>
        {props.signerRole && <div style={{ fontSize: 10, color: 'var(--color-text-secondary)' }}>{props.signerRole}</div>}
        {props.showDate && isSigned && props.signedAt && (
          <div style={{ fontSize: 9, color: 'var(--color-text-secondary)' }}>
            {new Date(props.signedAt).toLocaleDateString()}
          </div>
        )}
      </div>
    </div>
  );
});
