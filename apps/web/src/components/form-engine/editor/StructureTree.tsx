'use client';

// Form Engine — Editor Structure tree (spec §6.2, left pane).
//
// A hierarchical Sections → child-fields tree built from the flat
// `EditorElement[]` via `buildStructureTree`. Clicking any node selects the
// element (which syncs the center list + right detail). Section nodes collapse;
// leaf rows show the required marker + an issue dot when an expression on that
// field is invalid.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { isLeafField } from '@ga10/shared';
import {
  buildStructureTree,
  displayLabel,
  elementIcon,
  isRequired,
  type EditorElement,
  type StructureNode,
} from './field-element';

export interface StructureTreeProps {
  elements: EditorElement[];
  selectedCid: string | null;
  /** Set of cids that currently carry an invalid expression. */
  issueCids: ReadonlySet<string>;
  onSelect: (cid: string) => void;
}

export function StructureTree({
  elements,
  selectedCid,
  issueCids,
  onSelect,
}: StructureTreeProps) {
  const t = useTranslations('formEngine.editor');
  const tree = buildStructureTree(elements);

  return (
    <div className="fe-ed-pane is-structure">
      <div className="fe-ed-pane-header">
        <i className="pi pi-sitemap" aria-hidden style={{ color: 'var(--fe-ink-3)' }} />
        <span className="fe-ed-pane-title">{t('structure')}</span>
      </div>
      <div className="fe-ed-pane-scroll">
        {elements.length === 0 ? (
          <div className="fe-ed-empty">
            <i className="pi pi-sitemap" aria-hidden />
            <span className="fe-ed-empty-text">{t('emptyForm')}</span>
          </div>
        ) : (
          tree.map((node, i) => (
            <StructureTreeNode
              // biome-ignore lint/suspicious/noArrayIndexKey: section cid may be null for the implicit top group
              key={node.cid ?? `top-${i}`}
              node={node}
              selectedCid={selectedCid}
              issueCids={issueCids}
              onSelect={onSelect}
              untitledSection={t('untitledSection')}
              untitledField={t('untitledField')}
              collapseLabel={t('collapse')}
              expandLabel={t('expand')}
            />
          ))
        )}
      </div>
    </div>
  );
}

function StructureTreeNode({
  node,
  selectedCid,
  issueCids,
  onSelect,
  untitledSection,
  untitledField,
  collapseLabel,
  expandLabel,
}: {
  node: StructureNode;
  selectedCid: string | null;
  issueCids: ReadonlySet<string>;
  onSelect: (cid: string) => void;
  untitledSection: string;
  untitledField: string;
  collapseLabel: string;
  expandLabel: string;
}) {
  const [open, setOpen] = useState(true);

  const fieldRows = node.fields.map((f) => (
    <LeafRow
      key={f.cid}
      row={f}
      selected={selectedCid === f.cid}
      hasIssue={issueCids.has(f.cid)}
      onSelect={onSelect}
      untitledField={untitledField}
    />
  ));

  // Implicit top-level group (no section sentinel) — render its leaves flat.
  if (node.section === null) {
    return <div className="fe-ed-tree-section">{fieldRows}</div>;
  }

  const sectionCid = node.cid as string;
  const label = displayLabel(node.section) || untitledSection;

  return (
    <div className="fe-ed-tree-section">
      {/* biome-ignore lint/a11y/useSemanticElements: a section row hosts a nested collapse <button>, so the outer node can't itself be a <button> */}
      <div
        className={`fe-ed-tree-row is-section${
          selectedCid === sectionCid ? ' is-selected' : ''
        }`}
        role="button"
        tabIndex={0}
        onClick={() => onSelect(sectionCid)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(sectionCid);
          }
        }}
        aria-current={selectedCid === sectionCid}
      >
        <Button
          type="button"
          text
          rounded
          size="small"
          className="fe-ed-tree-toggle"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
          aria-label={open ? collapseLabel : expandLabel}
          aria-expanded={open}
          icon={open ? 'pi pi-chevron-down' : 'pi pi-chevron-right'}
        />
        <i className="pi pi-bars" aria-hidden style={{ fontSize: 12 }} />
        <span className="fe-ed-tree-label">{label}</span>
      </div>
      {open && <div className="fe-ed-tree-children">{fieldRows}</div>}
    </div>
  );
}

function LeafRow({
  row,
  selected,
  hasIssue,
  onSelect,
  untitledField,
}: {
  row: EditorElement;
  selected: boolean;
  hasIssue: boolean;
  onSelect: (cid: string) => void;
  untitledField: string;
}) {
  const required = isRequired(row.element);
  const label = displayLabel(row.element) || untitledField;
  // Leaf row stays as a native `<button>` — multi-element row content (icon,
  // label, required marker, issue dot) doesn't fit PR `Button`'s flex layout.
  return (
    <button
      type="button"
      className={`fe-ed-tree-row${selected ? ' is-selected' : ''}`}
      onClick={() => onSelect(row.cid)}
      aria-current={selected}
    >
      <i
        className={elementIcon(row.element)}
        aria-hidden
        style={{ fontSize: 12, color: 'var(--fe-ink-3)' }}
      />
      <span className="fe-ed-tree-label">{label}</span>
      {required && (
        <span className="fe-ed-tree-req" aria-hidden>
          *
        </span>
      )}
      {isLeafField(row.element) && hasIssue && (
        <span className="fe-ed-tree-issue" aria-hidden />
      )}
    </button>
  );
}
