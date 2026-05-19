'use client';

// Form Engine editor — structure tree.
//
// FE-5 (editor canvas). A read-only outline of the form grouped into
// sections, mirroring `buildStructureTree`. Clicking a node selects the
// corresponding element in the field list.

import { useTranslations } from 'next-intl';
import { elementIcon, type StructureNode } from './field-element';
import { displayLabel } from './field-element';

interface StructureTreeProps {
  nodes: StructureNode[];
  selectedCid: string | null;
  onSelect: (cid: string) => void;
}

/** The collapsible section/field outline shown above the field list. */
export function StructureTree({
  nodes,
  selectedCid,
  onSelect,
}: StructureTreeProps) {
  const t = useTranslations('formEngine.editor');

  return (
    <nav style={styles.root} aria-label={t('structure')}>
      <h3 style={styles.heading}>{t('structure')}</h3>
      <ul style={styles.tree}>
        {nodes.map((node, i) => (
          <li key={node.cid ?? `implicit-${i}`}>
            {node.section && node.cid ? (
              <button
                type="button"
                style={{
                  ...styles.sectionNode,
                  ...(selectedCid === node.cid ? styles.nodeSelected : {}),
                }}
                onClick={() => onSelect(node.cid as string)}
              >
                <span
                  className="material-symbols-outlined"
                  aria-hidden
                  style={styles.icon}
                >
                  segment
                </span>
                <span style={styles.nodeLabel}>
                  {displayLabel(node.section) || t('untitledSection')}
                </span>
              </button>
            ) : (
              node.fields.length > 0 && (
                <span style={styles.implicitNode}>{t('topLevel')}</span>
              )
            )}
            <ul style={styles.fieldList}>
              {node.fields.map((field) => (
                <li key={field.cid}>
                  <button
                    type="button"
                    style={{
                      ...styles.fieldNode,
                      ...(selectedCid === field.cid ? styles.nodeSelected : {}),
                    }}
                    onClick={() => onSelect(field.cid)}
                  >
                    <span
                      className="material-symbols-outlined"
                      aria-hidden
                      style={styles.fieldIcon}
                    >
                      {elementIcon(field.element)}
                    </span>
                    <span style={styles.nodeLabel}>
                      {displayLabel(field.element) || t('untitledField')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
        {nodes.every((n) => n.fields.length === 0 && !n.section) && (
          <li style={styles.empty}>{t('emptyForm')}</li>
        )}
      </ul>
    </nav>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 10,
    background: 'var(--color-bg-2)',
  },
  heading: {
    margin: '0 0 8px',
    fontSize: 11,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  tree: { listStyle: 'none', margin: 0, padding: 0 },
  fieldList: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    paddingInlineStart: 14,
  },
  sectionNode: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    width: '100%',
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    padding: '4px 6px',
    borderRadius: 4,
    fontSize: 12,
    fontWeight: 600,
    textAlign: 'start',
    color: 'var(--color-fg)',
  },
  implicitNode: {
    display: 'block',
    fontSize: 11,
    color: 'var(--color-muted)',
    padding: '2px 6px',
  },
  fieldNode: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    width: '100%',
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    padding: '3px 6px',
    borderRadius: 4,
    fontSize: 12,
    textAlign: 'start',
    color: 'var(--color-fg)',
  },
  nodeSelected: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
  },
  icon: { fontSize: 16, color: 'inherit' },
  fieldIcon: { fontSize: 14, color: 'inherit' },
  nodeLabel: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  empty: { fontSize: 12, color: 'var(--color-muted)', padding: '4px 6px' },
};
