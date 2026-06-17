'use client';

// Form Engine — DocsModal code block with a Copy button.

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';

export function CodeBlock({ snippet }: { snippet: string }) {
  const tCommon = useTranslations('formEngine.docs');
  const [copied, setCopied] = useState(false);
  const handleCopy = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(snippet).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1400);
      });
    }
  }, [snippet]);

  return (
    <div className="fe-docs-code-wrap">
      <pre className="fe-docs-code-block">
        <code>{snippet}</code>
      </pre>
      <Button
        type="button"
        text
        size="small"
        icon={copied ? 'pi pi-check' : 'pi pi-copy'}
        className="fe-docs-code-copy"
        aria-label={tCommon('copy')}
        onClick={handleCopy}
      >
        <span className="fe-docs-code-copy-label">
          {copied ? tCommon('copied') : tCommon('copy')}
        </span>
      </Button>
    </div>
  );
}
