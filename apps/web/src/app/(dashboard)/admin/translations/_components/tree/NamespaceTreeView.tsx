'use client';

/**
 * NamespaceTreeView (FR-UX-09). PrimeReact TreeTable rendering every key
 * grouped by namespace path. Leaves show per-language status dots; branches
 * roll up coverage.
 *
 * The view fetches up to 1000 keys client-side (pageSize=1000) to avoid the
 * lazy paging that the flat KeyTable uses — the tree only really helps when
 * you can see the whole forest at once.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { TreeTable, type TreeTableExpandedKeysType } from 'primereact/treetable';
import { Column } from 'primereact/column';
import type { TreeNode } from 'primereact/treenode';
import { listKeys, type ApiKey } from '@/lib/api/translations';
import { Icon } from '../ui';

export interface NamespaceTreeViewProps {
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  onEdit: (id: string) => void;
}

interface LeafData {
  keyId: string;
  keyPath: string;
  label: string;
  perLang: Record<string, 'published' | 'draft' | 'missing'>;
  isLeaf: true;
}

interface BranchData {
  label: string;
  fullPath: string;
  completedCount: number;
  totalCount: number;
  isLeaf: false;
}

type NodeData = LeafData | BranchData;

function classify(val: ApiKey['values'][string] | undefined): 'published' | 'draft' | 'missing' {
  if (!val?.value) return 'missing';
  return val.status === 'PUBLISHED' ? 'published' : 'draft';
}

function buildTree(keys: ApiKey[], langs: string[]): TreeNode[] {
  // Map of path → branch node. Leaves are keyed by the full keyPath.
  type Bucket = {
    path: string;
    label: string;
    childrenByName: Map<string, Bucket>;
    leaves: ApiKey[];
  };
  const root: Bucket = { path: '', label: '', childrenByName: new Map(), leaves: [] };

  for (const k of keys) {
    const segments = k.keyPath.split('.');
    let cursor = root;
    for (let i = 0; i < segments.length - 1; i++) {
      const seg = segments[i] ?? '';
      let child = cursor.childrenByName.get(seg);
      if (!child) {
        child = {
          path: cursor.path ? `${cursor.path}.${seg}` : seg,
          label: seg,
          childrenByName: new Map(),
          leaves: [],
        };
        cursor.childrenByName.set(seg, child);
      }
      cursor = child;
    }
    cursor.leaves.push(k);
  }

  const toNode = (bucket: Bucket): TreeNode => {
    const childNodes: TreeNode[] = [];
    for (const [, c] of bucket.childrenByName) childNodes.push(toNode(c));
    for (const leaf of bucket.leaves) {
      const segs = leaf.keyPath.split('.');
      const last = segs[segs.length - 1] ?? leaf.keyPath;
      const perLang: Record<string, 'published' | 'draft' | 'missing'> = {};
      for (const code of langs) perLang[code] = classify(leaf.values[code]);
      const data: LeafData = {
        keyId: leaf.id,
        keyPath: leaf.keyPath,
        label: last,
        perLang,
        isLeaf: true,
      };
      childNodes.push({ key: leaf.id, data });
    }
    // Compute coverage rollup for the branch.
    let totalCount = 0;
    let completedCount = 0;
    for (const child of childNodes) {
      const d = child.data as NodeData;
      if (d.isLeaf) {
        totalCount += langs.length;
        for (const code of langs) if (d.perLang[code] !== 'missing') completedCount += 1;
      } else {
        totalCount += d.totalCount;
        completedCount += d.completedCount;
      }
    }
    const data: BranchData = {
      label: bucket.label,
      fullPath: bucket.path,
      totalCount,
      completedCount,
      isLeaf: false,
    };
    return { key: bucket.path || '__root__', data, children: childNodes };
  };

  // Skip the root bucket's wrapping — return its top-level children.
  const result: TreeNode[] = [];
  for (const [, c] of root.childrenByName) result.push(toNode(c));
  // Surface root-level leaves (keyPath with no dots) as their own leaves.
  for (const leaf of root.leaves) {
    const perLang: Record<string, 'published' | 'draft' | 'missing'> = {};
    for (const code of langs) perLang[code] = classify(leaf.values[code]);
    const data: LeafData = {
      keyId: leaf.id,
      keyPath: leaf.keyPath,
      label: leaf.keyPath,
      perLang,
      isLeaf: true,
    };
    result.push({ key: leaf.id, data });
  }
  return result;
}

function statusDot(state: 'published' | 'draft' | 'missing'): string {
  if (state === 'published') return '#22c55e';
  if (state === 'draft') return '#f59e0b';
  return '#d1d5db';
}

export function NamespaceTreeView({ languages, onEdit }: NamespaceTreeViewProps) {
  const sp = useSearchParams();
  const [rows, setRows] = useState<ApiKey[] | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<TreeTableExpandedKeysType>({});

  const search = sp.get('search') ?? undefined;
  const namespace = sp.get('namespace') ?? undefined;
  const status = sp.get('status') ?? undefined;
  const missingLang = sp.get('missingLang') ?? undefined;

  useEffect(() => {
    let cancel = false;
    void (async () => {
      try {
        const res = await listKeys({
          pageSize: 1000,
          search: search || undefined,
          namespace: namespace && namespace !== 'all' ? namespace : undefined,
          status:
            status && status !== 'all'
              ? (status as 'Complete' | 'Incomplete' | 'Draft' | 'Orphaned')
              : undefined,
          missingLang: missingLang && missingLang !== 'all' ? missingLang : undefined,
        });
        if (!cancel) setRows(res.keys);
      } catch {
        if (!cancel) setRows([]);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [search, namespace, status, missingLang]);

  const langCodes = useMemo(() => languages.map((l) => l.code), [languages]);
  const nodes = useMemo(() => (rows ? buildTree(rows, langCodes) : []), [rows, langCodes]);

  // Auto-expand all top-level branches whenever filters change so the user
  // can immediately scan matches.
  useEffect(() => {
    if (!nodes.length) return;
    const all: TreeTableExpandedKeysType = {};
    const visit = (ns: TreeNode[]) => {
      for (const n of ns) {
        const d = n.data as NodeData;
        if (!d.isLeaf && n.children?.length) {
          all[String(n.key)] = true;
          if (n.children) visit(n.children);
        }
      }
    };
    visit(nodes);
    setExpandedKeys(all);
  }, [nodes]);

  return (
    <div style={{ padding: '14px 20px' }}>
      <div
        style={{
          background: '#fff',
          border: '1px solid var(--tm-border)',
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '10px 14px',
            borderBottom: '1px solid var(--tm-border)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--tm-text)',
          }}
        >
          Translations (tree view)
        </div>
        <TreeTable
          value={nodes}
          expandedKeys={expandedKeys}
          onToggle={(e) => setExpandedKeys(e.value)}
          tableStyle={{ fontFamily: 'var(--tm-font)' }}
          loading={rows === null}
        >
          <Column
            field="label"
            header="Key path"
            expander
            body={(node: TreeNode) => {
              const d = node.data as NodeData;
              if (d.isLeaf) {
                return (
                  <span style={{ fontFamily: 'var(--tm-mono)', fontSize: 12, color: 'var(--tm-text)' }}>
                    {d.label}
                  </span>
                );
              }
              const pct = d.totalCount ? Math.round((d.completedCount / d.totalCount) * 100) : 0;
              return (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontFamily: 'var(--tm-mono)', fontSize: 12, color: 'var(--tm-text)' }}>
                    {d.fullPath}
                  </strong>
                  <span style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>
                    — {d.completedCount}/{d.totalCount} keys complete ({pct}%)
                  </span>
                </span>
              );
            }}
          />
          {languages.map((lang) => (
            <Column
              key={lang.code}
              header={`${lang.flag ?? ''} ${lang.code.toUpperCase()}`}
              style={{ width: 70, textAlign: 'center' }}
              body={(node: TreeNode) => {
                const d = node.data as NodeData;
                if (!d.isLeaf) return null;
                const s = d.perLang[lang.code] ?? 'missing';
                return (
                  <span
                    role="img"
                    aria-label={`${lang.code}: ${s}`}
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: statusDot(s),
                    }}
                  />
                );
              }}
            />
          ))}
          <Column
            header=""
            style={{ width: 50, textAlign: 'right' }}
            body={(node: TreeNode) => {
              const d = node.data as NodeData;
              if (!d.isLeaf) return null;
              return (
                <button
                  type="button"
                  onClick={() => onEdit(d.keyId)}
                  title="Edit"
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--tm-text-3)',
                    padding: 4,
                  }}
                >
                  <Icon name="pencil" size={13} color="currentColor" />
                </button>
              );
            }}
          />
        </TreeTable>
      </div>
    </div>
  );
}
