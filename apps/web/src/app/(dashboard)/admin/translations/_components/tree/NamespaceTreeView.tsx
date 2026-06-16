'use client';

/**
 * NamespaceTreeView (FR-UX-09) — pixel-perfect rewrite of the v2 ref
 * (`tmp/translations_editor_v2/app/tree.jsx` lines 3-93). Recursive custom
 * component (no PrimeReact TreeTable) so the layout, indent (12+depth*22+6),
 * chevron rotation, per-language presence pills, status tag and hover-revealed
 * kebab match the prototype exactly.
 *
 * The fetch still hits `listKeys` (pageSize=1000 to load the whole forest
 * client-side — the tree only helps when you can see all of it).
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { listKeys, type ApiKey } from '@/lib/api/translations';
import { Icon, StatusTag, type StatusTagValue } from '../ui';

export interface NamespaceTreeViewProps {
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  onEdit: (id: string) => void;
}

interface TreeNode {
  name: string;
  children: Record<string, TreeNode>;
  keys: ApiKey[];
}

const LEAF_BASE_PX = 12;
const INDENT_PX = 22;

function buildTree(keys: ApiKey[]): Record<string, TreeNode> {
  const root: TreeNode = { name: '', children: {}, keys: [] };
  for (const k of keys) {
    const parts = k.keyPath.split('.');
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i] ?? '';
      if (!node.children[p]) {
        node.children[p] = { name: p, children: {}, keys: [] };
      }
      node = node.children[p]!;
    }
    node.keys.push(k);
  }
  return root.children;
}

function countKeys(n: TreeNode): number {
  return n.keys.length + Object.values(n.children).reduce((acc, c) => acc + countKeys(c), 0);
}

export function NamespaceTreeView({ languages, onEdit }: NamespaceTreeViewProps) {
  const t = useTranslations('translationManager.tree');
  const tTable = useTranslations('translationManager.table');
  const tAria = useTranslations('translationManager.shell.aria');
  const [rows, setRows] = useState<ApiKey[] | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancel = false;
    void (async () => {
      try {
        const res = await listKeys({ pageSize: 1000 });
        if (!cancel) setRows(res.keys);
      } catch {
        if (!cancel) setRows([]);
      }
    })();
    return () => {
      cancel = true;
    };
  }, []);

  const tree = useMemo(() => (rows ? buildTree(rows) : null), [rows]);

  // Default-open all folders (ref: expanded[path] !== false)
  const toggle = (path: string) =>
    setExpanded((m) => ({ ...m, [path]: m[path] === false ? true : false }));

  if (!tree) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="tm-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          background: 'var(--tm-surface)',
          border: '1px solid var(--tm-border)',
          borderRadius: 14,
          boxShadow: 'var(--tm-sh-sm)',
          padding: 16,
          overflowY: 'auto',
        }}
      >
        {Array.from({ length: 7 }).map((_, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <div
            key={i}
            className="tm-skeleton"
            style={{ height: 16, margin: '12px 0', width: `${60 + (i % 3) * 12}%` }}
          />
        ))}
      </div>
    );
  }

  if (rows && rows.length === 0) {
    return (
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--tm-surface)',
          border: '1px solid var(--tm-border)',
          borderRadius: 14,
          boxShadow: 'var(--tm-sh-sm)',
          padding: '64px 24px',
          textAlign: 'center',
          color: 'var(--tm-text-2)',
        }}
      >
        <div>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: 'var(--tm-surface-2)',
              border: '1px solid var(--tm-border-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--tm-text-3)',
              margin: '0 auto 8px',
            }}
          >
            <Icon name="tree" size={26} color="currentColor" />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--tm-text)' }}>
            {tTable('emptyMessage')}
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--tm-text-2)', maxWidth: 360, margin: '0 auto' }}>
            {tTable('emptyMessageBody')}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="tm-scroll"
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        background: 'var(--tm-surface)',
        border: '1px solid var(--tm-border)',
        borderRadius: 14,
        boxShadow: 'var(--tm-sh-sm)',
        padding: '10px 8px',
        overflowY: 'auto',
      }}
    >
      {Object.entries(tree).map(([name, node]) => (
        <TreeNode
          key={name}
          name={name}
          node={node}
          depth={0}
          path=""
          expanded={expanded}
          onToggle={toggle}
          onEdit={onEdit}
          languages={languages}
          tAria={tAria}
        />
      ))}
    </div>
  );
}

function TreeNode({
  name,
  node,
  depth,
  path,
  expanded,
  onToggle,
  onEdit,
  languages,
  tAria,
}: {
  name: string;
  node: TreeNode;
  depth: number;
  path: string;
  expanded: Record<string, boolean>;
  onToggle: (path: string) => void;
  onEdit: (id: string) => void;
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  tAria: ReturnType<typeof useTranslations<'translationManager.shell.aria'>>;
}) {
  const fullPath = path ? `${path}.${name}` : name;
  const open = expanded[fullPath] !== false;
  const count = countKeys(node);
  const [hover, setHover] = useState(false);
  return (
    <div>
      <div
        onClick={() => onToggle(fullPath)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          paddingLeft: LEAF_BASE_PX + depth * INDENT_PX,
          borderRadius: 8,
          fontWeight: 600,
          fontSize: 13.5,
          color: 'var(--tm-text)',
          background: hover ? 'var(--tm-surface-2)' : 'transparent',
          cursor: 'pointer',
        }}
      >
        <Icon
          name="chevronRight"
          size={15}
          color="var(--tm-text-3)"
          style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}
        />
        <Icon name="layers" size={15} color="var(--tm-accent)" />
        <span className="mono" style={{ fontSize: 12.5 }}>
          {name}
        </span>
        <span style={{ fontSize: 11.5, color: 'var(--tm-text-3)', fontWeight: 500 }}>
          {count} {count === 1 ? 'key' : 'keys'}
        </span>
      </div>
      {open && (
        <div>
          {Object.entries(node.children).map(([cn, cnode]) => (
            <TreeNode
              key={cn}
              name={cn}
              node={cnode}
              depth={depth + 1}
              path={fullPath}
              expanded={expanded}
              onToggle={onToggle}
              onEdit={onEdit}
              languages={languages}
              tAria={tAria}
            />
          ))}
          {node.keys.map((k) => (
            <TreeLeaf
              key={k.id}
              k={k}
              depth={depth + 1}
              onEdit={onEdit}
              languages={languages}
              tAria={tAria}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TreeLeaf({
  k,
  depth,
  onEdit,
  languages,
  tAria,
}: {
  k: ApiKey;
  depth: number;
  onEdit: (id: string) => void;
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  tAria: ReturnType<typeof useTranslations<'translationManager.shell.aria'>>;
}) {
  const [hover, setHover] = useState(false);
  const leaf = k.keyPath.split('.').slice(-1)[0] ?? k.keyPath;
  return (
    <div
      onClick={() => onEdit(k.id)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '8px 14px',
        paddingLeft: LEAF_BASE_PX + depth * INDENT_PX + 6,
        borderRadius: 8,
        cursor: 'pointer',
        background: hover ? 'var(--tm-surface-2)' : 'transparent',
        transition: 'background .1s',
      }}
    >
      <Icon name="dot" size={7} color="var(--tm-text-3)" />
      <span
        className="mono"
        title={k.keyPath}
        style={{
          fontSize: 12.5,
          color: 'var(--tm-text)',
          minWidth: 200,
          flex: '0 0 auto',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {leaf}
      </span>
      <span
        style={{
          flex: 1,
          fontSize: 12.5,
          color: 'var(--tm-text-2)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {k.values.en?.value || '—'}
      </span>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {languages
          .filter((l) => !l.isBase)
          .map((l) => {
            const e = k.values[l.code];
            const has = !!(e?.value);
            return (
              <span
                key={l.code}
                title={`${l.name}: ${has ? 'present' : 'missing'}`}
                style={{
                  width: 22,
                  fontSize: 10.5,
                  fontWeight: 600,
                  textAlign: 'center',
                  padding: '2px 0',
                  borderRadius: 5,
                  color: has ? 'var(--tm-success)' : 'var(--tm-text-3)',
                  background: has ? 'var(--tm-success-light)' : 'var(--tm-border-light)',
                  fontFamily: 'var(--tm-mono)',
                }}
              >
                {l.code}
              </span>
            );
          })}
        <StatusTag status={k.status as StatusTagValue} small />
      </div>
      <button
        type="button"
        style={{
          opacity: hover ? 1 : 0,
          transition: 'opacity .12s',
          background: 'none',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
        }}
        onClick={(e) => e.stopPropagation()}
        title={tAria('more')}
        aria-label={tAria('more')}
      >
        <Icon name="kebab" size={15} color="var(--tm-text-2)" />
      </button>
    </div>
  );
}
