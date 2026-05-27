'use client';

import { useState } from 'react';
import { Sidebar } from 'primereact/sidebar';

export interface DocsSidebarProps {
  open: boolean;
  onClose: () => void;
}

const DOCS = [
  {
    id: 'quick-start',
    title: 'Quick start',
    body: `## Quick start

Use the Translation Manager to author and publish UI strings.

1. Create a new key with **+ New key**.
2. Fill in the English value (required).
3. Save as draft. Publish when you're ready.`,
  },
  {
    id: 'keypath',
    title: 'KeyPath conventions',
    body: `## KeyPath conventions

Keys follow the format \`namespace.feature.detail\`. Only letters, digits, underscores, dots, and hyphens are allowed.`,
  },
  {
    id: 'workflow',
    title: 'Editor workflow',
    body: `## Editor workflow

Edits are stored as **DRAFT**. Publishing promotes every DRAFT to **PUBLISHED** and writes \`messages/*.json\`.`,
  },
  {
    id: 'using-ai',
    title: 'Using AI',
    body: `## Using AI

AI generation arrives in Phase 3. The buttons in the editor are placeholders for now.`,
  },
  {
    id: 'version-system',
    title: 'Version system',
    body: `## Version system

Each publish creates a numbered version with a snapshot. You can restore a previous version — it reseeds the DRAFTs so you can review before re-publishing.`,
  },
  {
    id: 'shared',
    title: 'Shared translations',
    body: `## Shared translations

Group reusable strings (e.g. **Save**, **Cancel**) into shared groups so multiple keys point to the same canonical value.`,
  },
  {
    id: 'faq',
    title: 'FAQ',
    body: `## FAQ

**Why is my key marked as orphaned?** It exists in the database but no longer appears in \`apps/web/messages/*.json\`. Run **Sync** to reset orphan flags.`,
  },
];

export function DocsSidebar({ open, onClose }: DocsSidebarProps) {
  const [active, setActive] = useState(DOCS[0]?.id ?? 'quick-start');
  const doc = DOCS.find((d) => d.id === active) ?? DOCS[0];

  return (
    <Sidebar visible={open} position="right" onHide={onClose} style={{ width: 700, maxWidth: '95vw' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', height: '100%', gap: 16 }}>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 4, borderRight: '1px solid var(--tm-border)', paddingRight: 8 }}>
          {DOCS.map((d) => (
            <button
              type="button"
              key={d.id}
              onClick={() => setActive(d.id)}
              style={{
                textAlign: 'left',
                padding: '6px 10px',
                border: 'none',
                background: active === d.id ? 'var(--tm-accent-light)' : 'transparent',
                color: active === d.id ? 'var(--tm-accent)' : 'var(--tm-text-2)',
                cursor: 'pointer',
                borderRadius: 5,
                fontSize: 13,
                fontFamily: 'var(--tm-font)',
              }}
            >
              {d.title}
            </button>
          ))}
        </nav>
        <article
          style={{
            overflowY: 'auto',
            padding: '4px 16px',
            fontFamily: 'var(--tm-font)',
            color: 'var(--tm-text)',
            fontSize: 14,
            lineHeight: 1.6,
            whiteSpace: 'pre-wrap',
          }}
        >
          {doc?.body}
        </article>
      </div>
    </Sidebar>
  );
}
