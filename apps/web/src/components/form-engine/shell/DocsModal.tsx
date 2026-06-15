'use client';

// Form Engine — DocsModal (redesigned).
//
// Single PrimeReact Dialog launched from `DocsDropdown`. Receives a `topic`
// key matching one of the 6 documentation articles (gettingStarted, fieldTypes,
// expressions, catalogs, aiTools, publishing) and renders the corresponding
// structured article using a hero gradient header, a left-rail table of
// contents (collapsing to a chip strip on mobile), section cards in the
// right pane, operator/code chips and copyable code blocks.
//
// The Dialog is portaled to <body> by PrimeReact, so the modal body is wrapped
// in a `.fe-scope` div so the `--fe-*` tokens cascade. On desktop the modal is
// ~960px wide; on mobile (<=640px) it is full-screen.
//
// Public API is unchanged: <DocsModal open topic onClose />.
//
// The implementation is composed from focused sibling modules under
// `./docs-modal/`; this file stays the public entry point.

import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { DocsHeader } from './docs-modal/DocsHeader';
import { DocsLayout } from './docs-modal/DocsLayout';
import { TOPIC_ICONS } from './docs-modal/types';
import type { DocsModalProps, DocsTopic } from './docs-modal/types';

export type { DocsModalProps, DocsTopic };

export function DocsModal({ open, topic, onClose }: DocsModalProps) {
  const t = useTranslations('formEngine.docs.articles');
  const tCommon = useTranslations('formEngine.docs');
  const icon = TOPIC_ICONS[topic];
  const title = tCommon(topic);
  const subtitle = tCommon(`${topic}Sub`);

  return (
    <AppDialog
      visible={open}
      onHide={onClose}
      showHeader={false}
      modal
      dismissableMask
      closeOnEscape
      className="fe-docs-modal-dialog"
      contentClassName="fe-docs-modal-content"
      style={{ width: 'min(960px, 96vw)' }}
      contentStyle={{ padding: 0 }}
    >
      <div className="fe-scope fe-docs-modal-root">
        <DocsHeader
          icon={icon}
          title={title}
          subtitle={subtitle}
          onClose={onClose}
        />
        <DocsLayout topic={topic} t={t} tocLabel={tCommon('toc')} />
      </div>
    </AppDialog>
  );
}
