'use client';

/**
 * RecipientPicker
 *
 * Multi-type recipient selector for alerts. Lets the admin add a mix of:
 *   - Individual users  (searched via /api/admin/users?search=)
 *   - Roles             (pre-loaded from /api/admin/roles — static list)
 *   - Offices           (searched via /api/offices?search=)
 *   - Broadcast (All)   (mutually exclusive with the above)
 *
 * Each selected item renders as a chip with a type badge. The "All" option
 * clears any existing selections and locks the picker.
 */

import { useState, useEffect, useRef, useCallback, type CSSProperties } from 'react';
import { listAdminUsers, listRoles, type AdminUserRow, type RoleRow } from '@/lib/api/admin-user';
import { listOffices, type OfficeRow } from '@/lib/api/office';
import type { AlertRecipientInput, AlertRecipientType } from '@/lib/api/alert';

// ─── Local types ──────────────────────────────────────────────────────────────

type RecipientChip = {
  key:   string;           // unique key for React
  type:  AlertRecipientType;
  id?:   string;           // absent for 'all'
  label: string;
};

// ─── Badge colours ────────────────────────────────────────────────────────────

const TYPE_STYLES: Record<AlertRecipientType, React.CSSProperties> = {
  all:    { background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d' },
  user:   { background: '#dbeafe', color: '#1e40af', border: '1px solid #93c5fd' },
  role:   { background: '#f3e8ff', color: '#6b21a8', border: '1px solid #d8b4fe' },
  office: { background: '#d1fae5', color: '#065f46', border: '1px solid #6ee7b7' },
};

const TYPE_LABELS: Record<AlertRecipientType, string> = {
  all:    'All',
  user:   'User',
  role:   'Role',
  office: 'Office',
};

// ─── Dropdown item ────────────────────────────────────────────────────────────

type DropdownItem =
  | { kind: 'broadcast' }
  | { kind: 'role';   row: RoleRow }
  | { kind: 'user';   row: AdminUserRow }
  | { kind: 'office'; row: OfficeRow };

function itemKey(item: DropdownItem): string {
  if (item.kind === 'broadcast') return '__all__';
  return `${item.kind}:${item.row.id}`;
}

function itemLabel(item: DropdownItem): string {
  if (item.kind === 'broadcast') return 'All users';
  if (item.kind === 'role')   return item.row.name;
  if (item.kind === 'office') return item.row.name ?? item.row.code;
  const u = item.row;
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ');
  return name ? `${name} (${u.email ?? ''})` : (u.email ?? u.id);
}

function itemToRecipient(item: DropdownItem): AlertRecipientInput {
  if (item.kind === 'broadcast') return { type: 'all' };
  if (item.kind === 'role')      return { type: 'role',   id: item.row.id };
  if (item.kind === 'office')    return { type: 'office', id: item.row.id };
  return { type: 'user', id: item.row.id };
}

function itemToChip(item: DropdownItem): RecipientChip {
  if (item.kind === 'broadcast') return { key: '__all__', type: 'all', label: 'All users' };
  const type = item.kind as AlertRecipientType;
  return { key: itemKey(item), type, id: item.row.id, label: itemLabel(item) };
}

// ─── Hook: debounced search ───────────────────────────────────────────────────

function useDebounce<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

// ─── Main component ───────────────────────────────────────────────────────────

export type RecipientPickerProps = {
  value:    AlertRecipientInput[];
  onChange: (next: AlertRecipientInput[]) => void;
  error?:   string;
};

export function RecipientPicker({ value, onChange, error }: RecipientPickerProps) {
  const [search, setSearch]     = useState('');
  const [open, setOpen]         = useState(false);
  const [loading, setLoading]   = useState(false);
  const [roles, setRoles]       = useState<RoleRow[]>([]);
  const [users, setUsers]       = useState<AdminUserRow[]>([]);
  const [offices, setOffices]   = useState<OfficeRow[]>([]);

  const inputRef    = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debouncedSearch = useDebounce(search, 300);

  // Dropdown anchor coords (fixed-position, escapes overflow:hidden parents)
  const [dropPos, setDropPos] = useState<{
    top?: number; bottom?: number; left: number; width: number;
  } | null>(null);

  const calcPos = useCallback(() => {
    if (!containerRef.current) return;
    const r = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const above = spaceBelow < 260 && r.top > 260;
    setDropPos(
      above
        ? { bottom: window.innerHeight - r.top + 4, left: r.left, width: r.width }
        : { top: r.bottom + 4,                      left: r.left, width: r.width },
    );
  }, []);

  const hasAll = value.some((r) => r.type === 'all');

  // Pre-load roles once (static list)
  useEffect(() => {
    listRoles().then(setRoles).catch(() => setRoles([]));
  }, []);

  // Search users & offices on debounced input
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      listAdminUsers({ search: debouncedSearch || undefined, limit: 10 }),
      listOffices({ search: debouncedSearch || undefined, limit: 10 }),
    ])
      .then(([u, o]) => {
        if (cancelled) return;
        setUsers(u.rows);
        setOffices(o.rows);
      })
      .catch(() => { if (!cancelled) { setUsers([]); setOffices([]); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [debouncedSearch, open]);

  // Recalculate dropdown position on scroll/resize while open
  useEffect(() => {
    if (!open) { setDropPos(null); return; }
    calcPos();
    window.addEventListener('scroll', calcPos, true);
    window.addEventListener('resize', calcPos);
    return () => {
      window.removeEventListener('scroll', calcPos, true);
      window.removeEventListener('resize', calcPos);
    };
  }, [open, calcPos]);

  // Close on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (
        dropdownRef.current && !dropdownRef.current.contains(e.target as Node) &&
        inputRef.current   && !inputRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Build current selection keys for fast lookup
  const selectedKeys = new Set(
    value.map((r) => r.type === 'all' ? '__all__' : `${r.type}:${r.id}`),
  );

  const select = useCallback((item: DropdownItem) => {
    const k = itemKey(item);
    if (selectedKeys.has(k)) return; // already added

    if (item.kind === 'broadcast') {
      // 'all' is exclusive
      onChange([{ type: 'all' }]);
    } else {
      // If 'all' was selected, remove it first
      const next = value.filter((r) => r.type !== 'all');
      onChange([...next, itemToRecipient(item)]);
    }
    setSearch('');
    inputRef.current?.focus();
  }, [value, onChange, selectedKeys]);

  const remove = useCallback((key: string) => {
    onChange(
      value.filter((r) => {
        const k = r.type === 'all' ? '__all__' : `${r.type}:${'id' in r ? r.id : ''}`;
        return k !== key;
      }),
    );
  }, [value, onChange]);

  // Build current chips for display
  const chips: RecipientChip[] = value.map((r) => {
    if (r.type === 'all') return { key: '__all__', type: 'all', label: 'All users' };
    return { key: `${r.type}:${r.id}`, type: r.type, id: r.id, label: `${TYPE_LABELS[r.type]} ${r.id.slice(0, 8)}…` };
  });

  // Build dropdown items
  const filteredRoles = roles.filter(
    (r) => !debouncedSearch || r.name.toLowerCase().includes(debouncedSearch.toLowerCase()),
  );

  const dropdownSections: { header: string; items: DropdownItem[] }[] = [];

  if (!debouncedSearch) {
    dropdownSections.push({ header: '', items: [{ kind: 'broadcast' }] });
  }
  if (filteredRoles.length > 0) {
    dropdownSections.push({ header: 'Roles', items: filteredRoles.map((r) => ({ kind: 'role' as const, row: r })) });
  }
  if (users.length > 0) {
    dropdownSections.push({ header: 'Users', items: users.map((r) => ({ kind: 'user' as const, row: r })) });
  }
  if (offices.length > 0) {
    dropdownSections.push({ header: 'Offices', items: offices.map((r) => ({ kind: 'office' as const, row: r })) });
  }

  return (
    <div ref={containerRef} style={s.root}>
      {/* Chip list + input */}
      <div
        style={{ ...s.inputBox, ...(error ? s.inputBoxError : {}), ...(hasAll ? s.inputBoxLocked : {}) }}
        onClick={() => { if (!hasAll) { setOpen(true); inputRef.current?.focus(); } }}
      >
        {chips.map((chip) => (
          <span key={chip.key} style={{ ...s.chip, ...TYPE_STYLES[chip.type] }}>
            <span style={s.chipBadge}>{TYPE_LABELS[chip.type]}</span>
            {chip.label}
            <button
              type="button"
              style={s.chipRemove}
              onClick={(e) => { e.stopPropagation(); remove(chip.key); }}
              aria-label={`Remove ${chip.label}`}
            >
              ×
            </button>
          </span>
        ))}

        {!hasAll && (
          <input
            ref={inputRef}
            style={s.textInput}
            placeholder={chips.length === 0 ? 'Search users, roles or offices…' : ''}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            autoComplete="off"
          />
        )}

        {hasAll && (
          <span style={s.lockedNote}>Sending to all active users</span>
        )}
      </div>

      {/* Dropdown — fixed-positioned to escape overflow:hidden ancestors */}
      {open && !hasAll && dropPos && (
        <div ref={dropdownRef} style={dropdownStyle(dropPos)}>
          {loading && <div style={s.loadingRow}>Searching…</div>}

          {!loading && dropdownSections.length === 0 && (
            <div style={s.emptyRow}>No results</div>
          )}

          {!loading && dropdownSections.map((section) => (
            <div key={section.header}>
              {section.header && <div style={s.sectionHeader}>{section.header}</div>}
              {section.items.map((item) => {
                const k = itemKey(item);
                const already = selectedKeys.has(k);
                return (
                  <button
                    key={k}
                    type="button"
                    style={{ ...s.dropdownItem, ...(already ? s.dropdownItemSelected : {}) }}
                    onClick={() => select(item)}
                    disabled={already}
                  >
                    <span style={{ ...s.dropdownBadge, ...TYPE_STYLES[item.kind === 'broadcast' ? 'all' : item.kind as AlertRecipientType] }}>
                      {item.kind === 'broadcast' ? 'All' : TYPE_LABELS[item.kind as AlertRecipientType]}
                    </span>
                    {itemLabel(item)}
                    {already && <span style={s.checkmark}>✓</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {error && <span style={s.errorText}>{error}</span>}
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

function dropdownStyle(pos: { top?: number; bottom?: number; left: number; width: number }): CSSProperties {
  return {
    position:     'fixed',
    top:          pos.top,
    bottom:       pos.bottom,
    left:         pos.left,
    width:        pos.width,
    background:   'var(--color-surface, #fff)',
    border:       '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    boxShadow:    '0 4px 16px rgba(0,0,0,0.12)',
    zIndex:       9999,
    maxHeight:    280,
    overflowY:    'auto',
  };
}

const s: Record<string, React.CSSProperties> = {
  root: { position: 'relative', width: '100%' },

  inputBox: {
    display:       'flex',
    flexWrap:      'wrap',
    alignItems:    'center',
    gap:           6,
    border:        '1px solid var(--color-border)',
    borderRadius:  'var(--radius)',
    padding:       '6px 10px',
    minHeight:     40,
    cursor:        'text',
    background:    'var(--color-surface, #fff)',
    boxSizing:     'border-box',
    width:         '100%',
  },
  inputBoxError:  { borderColor: 'var(--color-danger, #dc2626)' },
  inputBoxLocked: { cursor: 'default', background: 'var(--color-surface-subtle, #f9fafb)' },

  textInput: {
    border:      'none',
    outline:     'none',
    fontSize:    14,
    flex:        1,
    minWidth:    120,
    background:  'transparent',
    color:       'inherit',
  },

  lockedNote: { fontSize: 13, color: 'var(--color-muted)', fontStyle: 'italic' },

  chip: {
    display:      'inline-flex',
    alignItems:   'center',
    gap:          4,
    borderRadius: 9999,
    fontSize:     12,
    fontWeight:   500,
    padding:      '2px 8px 2px 4px',
    whiteSpace:   'nowrap',
  },
  chipBadge: {
    fontSize:     10,
    fontWeight:   700,
    padding:      '1px 4px',
    borderRadius: 9999,
    background:   'rgba(0,0,0,0.08)',
    marginRight:  2,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  chipRemove: {
    background:  'none',
    border:      'none',
    cursor:      'pointer',
    fontSize:    14,
    lineHeight:  1,
    padding:     '0 0 0 2px',
    color:       'inherit',
    opacity:     0.7,
  },

  sectionHeader: {
    padding:    '6px 12px 2px',
    fontSize:   11,
    fontWeight: 700,
    color:      'var(--color-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },

  dropdownItem: {
    display:     'flex',
    alignItems:  'center',
    gap:         8,
    width:       '100%',
    padding:     '7px 12px',
    fontSize:    13,
    border:      'none',
    background:  'none',
    cursor:      'pointer',
    textAlign:   'left',
    color:       'var(--color-fg)',
    transition:  'background 0.1s',
  },
  dropdownItemSelected: {
    color:   'var(--color-muted)',
    cursor:  'default',
  },

  dropdownBadge: {
    fontSize:     10,
    fontWeight:   700,
    padding:      '1px 5px',
    borderRadius: 9999,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    flexShrink:   0,
  },

  checkmark: {
    marginLeft: 'auto',
    fontSize:   12,
    color:      'var(--color-primary)',
  },

  loadingRow: { padding: '10px 12px', fontSize: 13, color: 'var(--color-muted)' },
  emptyRow:   { padding: '10px 12px', fontSize: 13, color: 'var(--color-muted)' },
  errorText:  { fontSize: 12, color: 'var(--color-danger, #dc2626)', marginTop: 4, display: 'block' },
};
