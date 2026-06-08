'use client';

// RecipientPicker — multi-select for users / roles / offices / all, with
// grouped, debounced search and a broadcast lock. Ported from the prototype's
// recipient-picker.jsx (.g-rp-* markup) and wired to the real data sources the
// previous implementation used:
//   - users   → GET /api/admin/users?search=   (listAdminUsers)
//   - roles   → GET /api/admin/roles           (listRoles, preloaded)
//   - offices → GET /api/offices?search=        (listOffices)

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import {
  type AdminUserRow,
  type AlertRecipientInput,
  type AlertRecipientType,
  listAdminUsers,
  listOffices,
  listRoles,
  type OfficeRow,
  type RoleRow,
} from '@/lib/api/alert';
import { Avatar, fullName } from './primitives';
import { Icon } from './Icon';

type ChipType = Exclude<AlertRecipientType, 'all'>;
const CT_CLASS: Record<ChipType, string> = {
  user: 'ct-user',
  role: 'ct-role',
  office: 'ct-office',
};

export interface RecipientPickerProps {
  value: AlertRecipientInput[];
  onChange: (next: AlertRecipientInput[]) => void;
  error?: string;
}

/** Close-on-outside-click hook. Ignores clicks inside either ref (control or the
 *  portaled dropdown, which lives outside the control in the DOM). */
function useClickOutside(
  ref: React.RefObject<HTMLElement | null>,
  handler: () => void,
  active: boolean,
  ref2?: React.RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!active) return;
    function onDown(e: MouseEvent) {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (ref2?.current?.contains(target)) return;
      handler();
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [ref, handler, active, ref2]);
}

export function RecipientPicker({ value, onChange, error }: RecipientPickerProps) {
  const t = useTranslations('adminPages.alerts');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [loading, setLoading] = useState(false);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [offices, setOffices] = useState<OfficeRow[]>([]);
  const [labelMap, setLabelMap] = useState<Record<string, string>>({});

  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  // The dropdown is portaled to <body> with fixed positioning so it floats above
  // the modal (PrimeReact Dialog) instead of being clipped / expanding its body.
  // It opens downward by default, flips up when there isn't room below, and its
  // height is capped to the available viewport space so it's never cut off.
  const [pos, setPos] = useState<{
    left: number;
    width: number;
    top: number | null;
    bottom: number | null;
    maxHeight: number;
  } | null>(null);
  useClickOutside(ref, () => setOpen(false), open, dropdownRef);

  const hasAll = value.some((r) => r.type === 'all');

  // Track the control's viewport rect while the dropdown is open (follows scroll/resize).
  useEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const GAP = 6;
      const MARGIN = 12;
      const spaceBelow = window.innerHeight - r.bottom - MARGIN;
      const spaceAbove = r.top - MARGIN;
      // Flip up only when below is too tight AND above has more room.
      const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(140, Math.min(340, openUp ? spaceAbove : spaceBelow));
      setPos({
        left: r.left,
        width: r.width,
        top: openUp ? null : r.bottom + GAP,
        bottom: openUp ? window.innerHeight - r.top + GAP : null,
        maxHeight,
      });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open]);

  // Preload roles once (static list).
  useEffect(() => {
    let cancelled = false;
    listRoles()
      .then((rows) => {
        if (cancelled) return;
        setRoles(rows);
        setLabelMap((m) => {
          const next = { ...m };
          for (const r of rows) next[`role:${r.id}`] = r.name;
          return next;
        });
      })
      .catch(() => {
        if (!cancelled) setRoles([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounce + async search (260ms while typing, 120ms when cleared).
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    const delay = query ? 260 : 120;
    const timer = setTimeout(() => setDebounced(query), delay);
    return () => clearTimeout(timer);
  }, [query, open]);

  // Fetch users + offices for the debounced query (abortable).
  useEffect(() => {
    if (!open) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let cancelled = false;
    setLoading(true);
    const search = debounced.trim() || undefined;
    Promise.all([listAdminUsers({ search, limit: 8 }), listOffices({ search, limit: 8 })])
      .then(([u, o]) => {
        if (cancelled || ctrl.signal.aborted) return;
        const activeUsers = u.rows.filter((row) => row.status === 'active' || row.status === null);
        setUsers(activeUsers);
        setOffices(o.rows);
        setLabelMap((m) => {
          const next = { ...m };
          for (const row of activeUsers) next[`user:${row.id}`] = fullName(row);
          for (const row of o.rows) next[`office:${row.id}`] = row.name ?? row.code;
          return next;
        });
      })
      .catch(() => {
        if (!cancelled && !ctrl.signal.aborted) {
          setUsers([]);
          setOffices([]);
        }
      })
      .finally(() => {
        if (!cancelled && !ctrl.signal.aborted) setLoading(false);
      });
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [debounced, open]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const isSelected = useCallback(
    (type: ChipType, id: string) => value.some((r) => r.type === type && r.id === id),
    [value],
  );

  const q = debounced.trim().toLowerCase();
  const showBroadcast = !q;
  const filteredRoles = roles.filter((r) => !q || r.name.toLowerCase().includes(q)).filter((r) => !isSelected('role', r.id));
  const filteredOffices = offices.filter((o) => !isSelected('office', o.id));
  const filteredUsers = users.filter((u) => !isSelected('user', u.id));

  function add(type: AlertRecipientType, id?: string) {
    if (type === 'all') {
      onChange([{ type: 'all' }]);
      setQuery('');
      return;
    }
    const next = value.filter((r) => r.type !== 'all');
    if (id) next.push({ type, id });
    onChange(next);
    setQuery('');
    inputRef.current?.focus();
  }

  function remove(type: AlertRecipientType, id?: string) {
    onChange(value.filter((r) => !(r.type === type && r.id === id)));
  }

  function chipLabel(r: AlertRecipientInput): string {
    if (r.type === 'all') return t('picker.allChip');
    return labelMap[`${r.type}:${r.id}`] ?? r.id ?? '';
  }

  return (
    <div className="g-rp" ref={ref}>
      <div
        className={`g-rp-control${error ? ' invalid' : ''}`}
        onClick={() => {
          if (!hasAll) {
            setOpen(true);
            inputRef.current?.focus();
          }
        }}
      >
        {hasAll ? (
          <span className="g-chip g-chip-all">
            <Icon name="broadcast" size={14} /> {t('picker.lockedNote')}
            <span
              className="chip-x"
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
              }}
            >
              <Icon name="x" size={12} />
            </span>
          </span>
        ) : (
          <>
            {value.map((r) => (
              <span className="g-chip" key={`${r.type}:${r.id}`}>
                <span className={`chip-type ${CT_CLASS[r.type as ChipType]}`}>{t(`picker.badge.${r.type}` as 'picker.badge.user')}</span>
                {chipLabel(r)}
                <span
                  className="chip-x"
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(r.type, r.id);
                  }}
                >
                  <Icon name="x" size={12} />
                </span>
              </span>
            ))}
            <input
              ref={inputRef}
              className="g-rp-input"
              value={query}
              placeholder={value.length ? t('picker.addMore') : t('picker.searchPlaceholder')}
              onFocus={() => setOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Backspace' && !query && value.length) {
                  const last = value[value.length - 1];
                  if (last) remove(last.type, last.id);
                }
              }}
            />
          </>
        )}
      </div>

      {value.length > 0 && !error && (
        <div className="g-help" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Icon name="users" size={13} /> {t('picker.audience', { count: value.length })}
        </div>
      )}
      {error && (
        <div className="g-error-text">
          <Icon name="alertTriangle" size={13} />
          {error}
        </div>
      )}

      {open && !hasAll && pos &&
        createPortal(
          <div
            ref={dropdownRef}
            className="g-rp-dropdown g-scroll"
            style={{
              position: 'fixed',
              left: pos.left,
              width: pos.width,
              right: 'auto',
              zIndex: 3000,
              maxHeight: pos.maxHeight,
              // Explicit 'auto' overrides the .g-rp-dropdown CSS `top` so only the
              // chosen side (top OR bottom) anchors the popover.
              top: pos.top ?? 'auto',
              bottom: pos.bottom ?? 'auto',
            }}
          >
          {loading ? (
            <div className="g-rp-empty">
              <span className="g-spinner" style={{ margin: '0 auto' }} />
            </div>
          ) : filteredRoles.length + filteredUsers.length + filteredOffices.length === 0 && !showBroadcast ? (
            <div className="g-rp-empty">{t('picker.noMatches', { query: debounced })}</div>
          ) : (
            <>
              {showBroadcast && (
                <>
                  <div className="g-rp-group-label">{t('picker.broadcast')}</div>
                  <div className="g-rp-opt g-rp-broadcast" onClick={() => add('all')}>
                    <span style={{ color: 'var(--g-primary)' }}>
                      <Icon name="broadcast" size={18} />
                    </span>
                    <div>
                      <div className="opt-name" style={{ color: 'var(--g-primary)' }}>
                        {t('picker.allChip')}
                      </div>
                      <div className="opt-sub">{t('picker.broadcastSub')}</div>
                    </div>
                  </div>
                </>
              )}
              {filteredRoles.length > 0 && <div className="g-rp-group-label">{t('picker.roles')}</div>}
              {filteredRoles.map((r) => (
                <div className="g-rp-opt" key={r.id} onClick={() => add('role', r.id)}>
                  <span style={{ color: 'var(--g-type-notification)' }}>
                    <Icon name="userTag" size={17} />
                  </span>
                  <div>
                    <div className="opt-name">{r.name}</div>
                  </div>
                </div>
              ))}
              {filteredOffices.length > 0 && <div className="g-rp-group-label">{t('picker.offices')}</div>}
              {filteredOffices.map((o) => (
                <div className="g-rp-opt" key={o.id} onClick={() => add('office', o.id)}>
                  <span style={{ color: 'var(--g-type-warning)' }}>
                    <Icon name="building" size={17} />
                  </span>
                  <div>
                    <div className="opt-name">{o.name ?? o.code}</div>
                    <div className="opt-sub">{o.code}</div>
                  </div>
                </div>
              ))}
              {filteredUsers.length > 0 && <div className="g-rp-group-label">{t('picker.users')}</div>}
              {filteredUsers.slice(0, 8).map((u) => (
                <div className="g-rp-opt" key={u.id} onClick={() => add('user', u.id)}>
                  <Avatar user={u} size={28} />
                  <div>
                    <div className="opt-name">{fullName(u)}</div>
                    <div className="opt-sub">{u.email}</div>
                  </div>
                </div>
              ))}
            </>
          )}
          </div>,
          document.body,
        )}
    </div>
  );
}
