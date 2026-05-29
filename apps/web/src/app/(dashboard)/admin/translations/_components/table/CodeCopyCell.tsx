'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '../ui';

export interface CodeCopyCellProps {
  code: string;
}

/**
 * Monospace `code` cell with a copy-to-clipboard affordance and a transient
 * "copied" check (P2-3). Hidden on tablet/mobile via the `.tm-col-code` /
 * `.tm-desktop-only` rules; on desktop it restores the prototype's copyable
 * code column. The button carries an accessible name (P2-9).
 */
export function CodeCopyCell({ code }: CodeCopyCellProps) {
  const t = useTranslations('translationManager.table');
  const [copied, setCopied] = useState(false);

  const onCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={copied ? t('codeCopied') : t('copyCode', { code })}
      title={copied ? t('codeCopied') : t('copyCode', { code })}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        border: 'none',
        background: 'none',
        cursor: 'pointer',
        padding: 0,
        fontFamily: 'var(--tm-mono)',
        fontSize: 11,
        color: copied ? 'var(--tm-success)' : 'var(--tm-text-3)',
        maxWidth: 160,
      }}
    >
      <span
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {code}
      </span>
      <Icon name={copied ? 'check' : 'copy'} size={11} color="currentColor" />
    </button>
  );
}
