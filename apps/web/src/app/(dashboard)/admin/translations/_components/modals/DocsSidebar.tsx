'use client';

/**
 * Right-side sidebar with internal Translation Manager documentation. Loads
 * the MDX files from `apps/web/content/translations-docs/` via
 * `GET /api/translations/docs` on first open and renders each section's
 * markdown body. The left nav highlights the active section.
 *
 * No external markdown dependency — a small `renderMarkdown` helper is
 * sufficient for our docs vocabulary (headings, paragraphs, lists, links,
 * inline code, bold, tables, HTML image placeholders).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { listTranslationDocs, type TranslationDoc } from '@/lib/api/translations';

export interface DocsSidebarProps {
  open: boolean;
  onClose: () => void;
}

export function DocsSidebar({ open, onClose }: DocsSidebarProps) {
  const t = useTranslations('translationManager.modals.docs');
  const [docs, setDocs] = useState<TranslationDoc[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetched = useRef(false);

  useEffect(() => {
    if (!open || fetched.current) return;
    fetched.current = true;
    listTranslationDocs()
      .then((res) => {
        setDocs(res.docs);
        if (res.docs[0]) setActiveId(res.docs[0].id);
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : t('loadError'));
      });
  }, [open, t]);

  const active = useMemo(
    () => docs?.find((d) => d.id === activeId) ?? docs?.[0] ?? null,
    [docs, activeId],
  );

  return (
    <AppDialog
      visible={open}
      onHide={onClose}
      header={t('title')}
      modal
      dismissableMask
      blockScroll
      className="tm-root tm-modal-panel"
      style={{ width: 760, maxWidth: '95vw' }}
      contentStyle={{ height: '80vh', display: 'flex', flexDirection: 'column' }}
      aria-modal="true"
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '190px 1fr',
          height: '100%',
          gap: 16,
        }}
      >
        <nav
          aria-label={t('navLabel')}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            borderRight: '1px solid var(--tm-border)',
            paddingRight: 8,
            overflowY: 'auto',
          }}
        >
          {!docs && !loadError && (
            <div style={{ padding: 8, fontSize: 12, color: 'var(--tm-text-3)' }}>{t('loading')}</div>
          )}
          {loadError && (
            <div style={{ padding: 8, fontSize: 12, color: 'var(--tm-danger)' }}>{loadError}</div>
          )}
          {docs?.map((d) => {
            const isActive = active?.id === d.id;
            return (
              <button
                type="button"
                key={d.id}
                onClick={() => setActiveId(d.id)}
                aria-current={isActive ? 'page' : undefined}
                style={{
                  textAlign: 'left',
                  padding: '7px 10px',
                  border: 'none',
                  background: isActive ? 'var(--tm-accent-light)' : 'transparent',
                  color: isActive ? 'var(--tm-accent)' : 'var(--tm-text-2)',
                  cursor: 'pointer',
                  borderRadius: 5,
                  fontSize: 13,
                  fontFamily: 'var(--tm-font)',
                  fontWeight: isActive ? 600 : 500,
                }}
              >
                {d.title}
              </button>
            );
          })}
        </nav>
        <article
          style={{
            overflowY: 'auto',
            padding: '4px 16px',
            fontFamily: 'var(--tm-font)',
            color: 'var(--tm-text)',
            fontSize: 14,
            lineHeight: 1.65,
          }}
        >
          {active ? <MarkdownBody body={active.body} title={active.title} /> : null}
        </article>
      </div>
    </AppDialog>
  );
}

// ── Tiny markdown renderer ──────────────────────────────────────────────────
// Supports just enough syntax for our docs:
//   #/## headings, paragraphs, - bullet lists, **bold**, `inline code`,
//   [text](url) links, > blockquotes, ``` fenced code blocks, basic tables.
// Image placeholders <!-- IMAGE: ... --> render as a dashed box.

interface MarkdownBodyProps {
  body: string;
  title: string;
}

function MarkdownBody({ body, title }: MarkdownBodyProps) {
  return (
    <div className="tm-docs-body">
      <h1
        style={{
          fontSize: 20,
          fontWeight: 700,
          color: 'var(--tm-text)',
          marginBottom: 12,
          marginTop: 0,
        }}
      >
        {title}
      </h1>
      {renderMarkdownBlocks(body)}
    </div>
  );
}

interface Block {
  kind: 'p' | 'h2' | 'h3' | 'ul' | 'ol' | 'code' | 'image' | 'table' | 'quote' | 'hr';
  text: string;
  items?: string[];
  rows?: string[][];
  lang?: string;
}

function renderMarkdownBlocks(body: string): React.ReactNode[] {
  const blocks: Block[] = [];
  const lines = body.split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    // Image placeholder
    const imgMatch = line.match(/^<!--\s*IMAGE:\s*(.+?)\s*-->$/);
    if (imgMatch) {
      blocks.push({ kind: 'image', text: imgMatch[1]! });
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push({ kind: 'h2', text: line.slice(3).trim() });
      i += 1;
      continue;
    }
    if (line.startsWith('### ')) {
      blocks.push({ kind: 'h3', text: line.slice(4).trim() });
      i += 1;
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      blocks.push({ kind: 'hr', text: '' });
      i += 1;
      continue;
    }
    // Fenced code block
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim();
      const buf: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').startsWith('```')) {
        buf.push(lines[i] ?? '');
        i += 1;
      }
      i += 1; // skip closing fence
      blocks.push({ kind: 'code', text: buf.join('\n'), lang });
      continue;
    }
    // Bullet list
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push({ kind: 'ul', text: '', items });
      continue;
    }
    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ kind: 'ol', text: '', items });
      continue;
    }
    // Blockquote
    if (line.startsWith('> ')) {
      const buf: string[] = [];
      while (i < lines.length && (lines[i] ?? '').startsWith('> ')) {
        buf.push((lines[i] ?? '').slice(2));
        i += 1;
      }
      blocks.push({ kind: 'quote', text: buf.join(' ') });
      continue;
    }
    // Table
    if (line.startsWith('|') && i + 1 < lines.length && /^\|[-:\s|]+\|$/.test(lines[i + 1] ?? '')) {
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? '').startsWith('|')) {
        const cells = (lines[i] ?? '')
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());
        // Skip the separator row.
        if (!/^[-:\s]+$/.test(cells[0] ?? '')) {
          rows.push(cells);
        }
        i += 1;
      }
      blocks.push({ kind: 'table', text: '', rows });
      continue;
    }
    // Paragraph — accumulate until blank line.
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    const buf: string[] = [line];
    i += 1;
    while (i < lines.length && (lines[i] ?? '').trim() !== '' && !isBlockStart(lines[i] ?? '')) {
      buf.push(lines[i] ?? '');
      i += 1;
    }
    blocks.push({ kind: 'p', text: buf.join(' ') });
  }

  return blocks.map((block, idx) => renderBlock(block, idx));
}

function isBlockStart(line: string): boolean {
  return (
    line.startsWith('## ') ||
    line.startsWith('### ') ||
    line.startsWith('- ') ||
    line.startsWith('* ') ||
    line.startsWith('> ') ||
    line.startsWith('```') ||
    line.startsWith('|') ||
    /^\d+\.\s+/.test(line) ||
    /^<!--\s*IMAGE:/.test(line)
  );
}

function renderBlock(block: Block, idx: number): React.ReactNode {
  const key = `b-${idx}`;
  switch (block.kind) {
    case 'h2':
      return (
        <h2
          key={key}
          style={{ fontSize: 16, fontWeight: 700, color: 'var(--tm-text)', marginTop: 22, marginBottom: 8 }}
        >
          {renderInline(block.text)}
        </h2>
      );
    case 'h3':
      return (
        <h3
          key={key}
          style={{ fontSize: 14, fontWeight: 600, color: 'var(--tm-text)', marginTop: 16, marginBottom: 6 }}
        >
          {renderInline(block.text)}
        </h3>
      );
    case 'hr':
      return (
        <hr
          key={key}
          style={{ border: 'none', borderTop: '1px solid var(--tm-border-light)', margin: '16px 0' }}
        />
      );
    case 'ul':
      return (
        <ul key={key} style={{ paddingLeft: 22, margin: '8px 0' }}>
          {block.items?.map((it, j) => (
            <li key={j} style={{ marginBottom: 4 }}>
              {renderInline(it)}
            </li>
          ))}
        </ul>
      );
    case 'ol':
      return (
        <ol key={key} style={{ paddingLeft: 22, margin: '8px 0' }}>
          {block.items?.map((it, j) => (
            <li key={j} style={{ marginBottom: 4 }}>
              {renderInline(it)}
            </li>
          ))}
        </ol>
      );
    case 'code':
      return (
        <pre
          key={key}
          style={{
            background: '#f5f7fb',
            border: '1px solid var(--tm-border-light)',
            borderRadius: 6,
            padding: 10,
            overflowX: 'auto',
            fontSize: 12,
            margin: '10px 0',
          }}
        >
          <code>{block.text}</code>
        </pre>
      );
    case 'quote':
      return (
        <blockquote
          key={key}
          style={{
            borderLeft: '3px solid var(--tm-accent)',
            paddingLeft: 12,
            color: 'var(--tm-text-2)',
            margin: '12px 0',
            fontStyle: 'italic',
          }}
        >
          {renderInline(block.text)}
        </blockquote>
      );
    case 'image':
      return (
        <div
          key={key}
          role="img"
          aria-label={block.text}
          style={{
            border: '1px dashed var(--tm-border)',
            borderRadius: 6,
            padding: '20px 12px',
            margin: '12px 0',
            color: 'var(--tm-text-3)',
            fontSize: 12,
            textAlign: 'center',
            background: '#fafbfd',
          }}
        >
          {block.text}
        </div>
      );
    case 'table': {
      const [head, ...body] = block.rows ?? [];
      return (
        <table
          key={key}
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            margin: '12px 0',
            fontSize: 13,
          }}
        >
          {head && (
            <thead>
              <tr>
                {head.map((cell, j) => (
                  <th
                    key={j}
                    style={{
                      textAlign: 'left',
                      padding: '6px 10px',
                      borderBottom: '1px solid var(--tm-border)',
                      background: '#fafbfd',
                    }}
                  >
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {body.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    style={{
                      padding: '6px 10px',
                      borderBottom: '1px solid var(--tm-border-light)',
                    }}
                  >
                    {renderInline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    case 'p':
    default:
      return (
        <p key={key} style={{ margin: '8px 0', color: 'var(--tm-text)' }}>
          {renderInline(block.text)}
        </p>
      );
  }
}

// Inline: **bold**, `code`, [text](url), *italic*.
function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\*[^*]+\*)/g;
  let lastIndex = 0;
  let nodeIdx = 0;
  let match = pattern.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0]!;
    const key = `i-${nodeIdx++}`;
    if (token.startsWith('**')) {
      parts.push(
        <strong key={key} style={{ fontWeight: 600 }}>
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`')) {
      parts.push(
        <code
          key={key}
          style={{
            background: '#f0f3f8',
            padding: '1px 5px',
            borderRadius: 3,
            fontSize: '0.9em',
            fontFamily: 'var(--tm-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)',
          }}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        parts.push(
          <a
            key={key}
            href={linkMatch[2]}
            style={{ color: 'var(--tm-accent)', textDecoration: 'none' }}
            onClick={(e) => e.preventDefault()}
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('*')) {
      parts.push(
        <em key={key} style={{ fontStyle: 'italic' }}>
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
    match = pattern.exec(text);
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}
