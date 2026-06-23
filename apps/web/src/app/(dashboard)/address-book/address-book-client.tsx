'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { DataTable, type DataTableSelectAllChangeEvent, type DataTableSelectionMultipleChangeEvent } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Sidebar } from 'primereact/sidebar';
import { MultiSelect } from 'primereact/multiselect';
import { Dropdown } from 'primereact/dropdown';
import { ProgressBar } from 'primereact/progressbar';
import { useToast } from '@/context/ToastContext';
import { useUxSettings } from '@/context/UxSettingsContext';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { AppDialog } from '@/components/ui/AppDialog';
import { ProgressSpinner } from 'primereact/progressspinner';
import {
  listContacts,
  deleteContact,
  listTags,
  listSavedSearches,
  deleteSavedSearch,
  createSavedSearch,
  exportUrl,
  type Contact,
  type ListContactsOpts,
  type SavedSearch,
  type ExportFormat,
} from '@/lib/api/address-book';
import { computeCompleteness } from '@/lib/contact-completeness';
import { ContactForm } from '@/components/address-book/ContactForm';

// ─── Avatar colors ────────────────────────────────────────────────────────────

const AVATAR_COLORS = [
  { bg: '#14b8a6', fg: '#fff' }, // teal
  { bg: '#8b5cf6', fg: '#fff' }, // violet
  { bg: '#3b82f6', fg: '#fff' }, // blue
  { bg: '#f97316', fg: '#fff' }, // orange
  { bg: '#ec4899', fg: '#fff' }, // pink
  { bg: '#10b981', fg: '#fff' }, // emerald
  { bg: '#6366f1', fg: '#fff' }, // indigo
  { bg: '#ef4444', fg: '#fff' }, // red
  { bg: '#f59e0b', fg: '#fff' }, // amber
  { bg: '#06b6d4', fg: '#fff' }, // cyan
  { bg: '#84cc16', fg: '#fff' }, // lime
  { bg: '#a855f7', fg: '#fff' }, // purple
];

function getAvatarColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]!;
}

// ─── Avatar ───────────────────────────────────────────────────────────────────

function Avatar({ hash, name, size = 36, status }: { hash: string | null; name: string; size?: number; status?: boolean }) {
  const { disableExternalAvatars } = useUxSettings();
  const initials = name.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const color = getAvatarColor(name);
  const dot = status !== undefined && (
    <span style={{
      position: 'absolute', bottom: 1, right: 1, width: 9, height: 9,
      borderRadius: '50%', background: status ? '#22c55e' : '#94a3b8',
      border: '2px solid #fff',
    }} />
  );
  if (hash && !disableExternalAvatars) {
    return (
      <div style={{ position: 'relative', display: 'inline-block', flexShrink: 0 }}>
        {/* biome-ignore lint/performance/noImgElement: external gravatar */}
        <img
          src={`https://www.gravatar.com/avatar/${hash}?d=identicon&s=${size * 2}`}
          width={size} height={size} alt={name}
          style={{ borderRadius: '50%', display: 'block' }}
        />
        {dot}
      </div>
    );
  }
  return (
    <div style={{ position: 'relative', display: 'inline-block', flexShrink: 0 }}>
      <span style={{
        width: size, height: size, borderRadius: '50%',
        background: color.bg, color: color.fg,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: size * 0.38, fontWeight: 700, userSelect: 'none',
      }}>
        {initials}
      </span>
      {dot}
    </div>
  );
}

// ─── Tag color map ────────────────────────────────────────────────────────────

const TAG_RULES: Array<{ keys: string[]; bg: string; color: string }> = [
  { keys: ['vip'],                   bg: '#f97316', color: '#fff' },
  { keys: ['cliente', 'client'],     bg: '#3b82f6', color: '#fff' },
  { keys: ['nuevo', 'new'],          bg: '#10b981', color: '#fff' },
  { keys: ['tech', 'tecnología'],    bg: '#0ea5e9', color: '#fff' },
  { keys: ['analytics', 'análisis'], bg: '#6366f1', color: '#fff' },
  { keys: ['internacional'],         bg: '#1d4ed8', color: '#fff' },
  { keys: ['proveedor', 'vendor'],   bg: '#14b8a6', color: '#fff' },
  { keys: ['consultor'],             bg: '#8b5cf6', color: '#fff' },
  { keys: ['aliado', 'partner'],     bg: '#06b6d4', color: '#fff' },
  { keys: ['inversor', 'investor'],  bg: '#f59e0b', color: '#fff' },
  { keys: ['empresa', 'enterprise'], bg: '#64748b', color: '#fff' },
  { keys: ['familiar', 'family'],    bg: '#ec4899', color: '#fff' },
  { keys: ['urgente', 'urgent'],     bg: '#ef4444', color: '#fff' },
];

function getTagStyle(tag: string) {
  const lower = tag.toLowerCase();
  for (const rule of TAG_RULES) {
    if (rule.keys.some((k) => lower === k || lower.startsWith(k))) {
      return { bg: rule.bg, color: rule.color };
    }
  }
  const c = getAvatarColor(tag);
  return { bg: c.bg, color: c.fg };
}

// ─── Completeness bar ─────────────────────────────────────────────────────────

function CompletenessBar({ contact, width = 72 }: { contact: Contact; width?: number }) {
  const pct = computeCompleteness({
    email: contact.email,
    phone: contact.phone,
    organization: contact.organization,
    address: contact.address,
    contactTypeCt: contact.contactTypeCt,
    jobCt: contact.jobCt,
    notes: contact.notes,
    tags: Array.isArray(contact.tags) ? contact.tags as string[] : [],
    consentGiven: contact.consentGiven,
    languagePref: contact.languagePref,
  });
  const barColor = pct >= 80 ? '#22c55e' : pct >= 40 ? '#f59e0b' : '#ef4444';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 108 }}>
      <ProgressBar value={pct} showValue={false} style={{ height: 6, width, flexShrink: 0 }} color={barColor} />
      <span style={{ fontSize: 12, fontWeight: 600, color: barColor, minWidth: 30 }}>{pct}%</span>
    </div>
  );
}

// ─── Tag chips ────────────────────────────────────────────────────────────────

function TagChips({ tags }: { tags: string[] }) {
  if (!tags.length) return <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>—</span>;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {tags.slice(0, 3).map((tag) => {
        const s = getTagStyle(tag);
        return (
          <span key={tag} style={{
            display: 'inline-flex', alignItems: 'center',
            padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600,
            background: s.bg, color: s.color, letterSpacing: 0.2,
          }}>
            {tag}
          </span>
        );
      })}
      {tags.length > 3 && <span style={{ fontSize: 11, color: 'var(--color-muted)', alignSelf: 'center' }}>+{tags.length - 3}</span>}
    </div>
  );
}

// ─── Card view ────────────────────────────────────────────────────────────────

function ContactCard({
  contact,
  selected,
  onToggleSelect,
  onDelete,
}: {
  contact: Contact;
  selected: boolean;
  onToggleSelect: () => void;
  onDelete: () => void;
}) {
  const tAb = useTranslations('dashboardPages');
  const emails = Array.isArray(contact.emails) ? contact.emails as string[] : contact.email ? [contact.email] : [];
  const phones = Array.isArray(contact.phones) ? contact.phones as string[] : contact.phone ? [contact.phone] : [];
  const tags = Array.isArray(contact.tags) ? contact.tags as string[] : [];
  const name = `${contact.firstName} ${contact.lastName}`;
  const isOverdue = contact.followUpAt && new Date(contact.followUpAt) < new Date();
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        border: selected ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
        borderRadius: 12, padding: 16, background: 'var(--color-bg)',
        display: 'flex', flexDirection: 'column', gap: 10, position: 'relative',
        transition: 'box-shadow 0.15s, transform 0.15s',
        transform: hovered ? 'translateY(-2px)' : 'none',
        boxShadow: hovered ? '0 4px 16px rgba(0,0,0,0.10)' : 'none',
        cursor: 'pointer',
      }}
    >
      {isOverdue && (
        <span style={{
          position: 'absolute', top: 10, right: 10, fontSize: 10,
          background: '#fef2f2', color: '#dc2626', borderRadius: 4, padding: '2px 6px', fontWeight: 600,
        }}>{tAb('addressBook.overdue')}</span>
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <input type="checkbox" checked={selected} onChange={onToggleSelect} style={{ marginTop: 4, flexShrink: 0 }} />
        <Avatar hash={contact.gravatarHash} name={name} size={40} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {name}
          </div>
          {contact.jobCt && <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{contact.jobCt}</div>}
          {contact.organization && <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{contact.organization}</div>}
        </div>
      </div>

      {emails.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--color-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {emails[0]}
        </div>
      )}
      {phones.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{phones[0]}</div>
      )}

      <TagChips tags={tags} />
      <CompletenessBar contact={contact} />

      <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
        <Link href={`/address-book/${contact.id}`} style={CS.cardBtn}>{tAb('addressBook.view')}</Link>
        <Link href={`/address-book/${contact.id}/edit`} style={CS.cardBtn}>{tAb('addressBook.edit')}</Link>
        <button type="button" style={CS.cardDel} onClick={onDelete}>{tAb('addressBook.delete')}</button>
      </div>
    </div>
  );
}

// ─── Filter Sidebar ───────────────────────────────────────────────────────────

interface Filters {
  tags: string[];
  contactTypeCt: string;
  status: string;
  overdue: boolean;
  consentGiven: string;
  hasEmail: string;
  hasPhone: string;
}

const DEFAULT_FILTERS: Filters = {
  tags: [], contactTypeCt: '', status: '', overdue: false, consentGiven: '', hasEmail: '', hasPhone: '',
};

function FilterSidebar({
  visible,
  onHide,
  filters,
  allTags,
  onApply,
}: {
  visible: boolean;
  onHide: () => void;
  filters: Filters;
  allTags: string[];
  onApply: (f: Filters) => void;
}) {
  const tAb = useTranslations('dashboardPages');
  const [draft, setDraft] = useState<Filters>(filters);

  useEffect(() => { setDraft(filters); }, [filters]);

  const BOOL_OPTS = [
    { label: tAb('addressBook.filter.any'), value: '' },
    { label: tAb('addressBook.filter.yes'), value: 'true' },
    { label: tAb('addressBook.filter.no'), value: 'false' },
  ];
  const STATUS_OPTS = [
    { label: tAb('addressBook.filter.any'), value: '' },
    { label: tAb('addressBook.filter.active'), value: 'true' },
    { label: tAb('addressBook.filter.inactive'), value: 'false' },
  ];

  function reset() {
    setDraft(DEFAULT_FILTERS);
    onApply(DEFAULT_FILTERS);
  }

  return (
    <Sidebar visible={visible} onHide={onHide} position="right" style={{ width: 320 }} header={tAb('addressBook.filter.title')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}>
        <div>
          <label style={LS.label}>{tAb('addressBook.filter.tags')}</label>
          <MultiSelect
            value={draft.tags}
            options={allTags.map((tag) => ({ label: tag, value: tag }))}
            onChange={(e) => setDraft((d) => ({ ...d, tags: e.value as string[] }))}
            placeholder={tAb('addressBook.filter.tagsPlaceholder')}
            style={{ width: '100%' }}
            display="chip"
          />
        </div>

        <div>
          <label style={LS.label}>{tAb('addressBook.filter.contactType')}</label>
          <InputText
            value={draft.contactTypeCt}
            onChange={(e) => setDraft((d) => ({ ...d, contactTypeCt: e.target.value }))}
            placeholder={tAb('addressBook.filter.contactTypePlaceholder')}
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label style={LS.label}>{tAb('addressBook.filter.status')}</label>
          <Dropdown
            value={draft.status}
            options={STATUS_OPTS}
            onChange={(e) => setDraft((d) => ({ ...d, status: e.value as string }))}
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label style={LS.label}>{tAb('addressBook.filter.consentGiven')}</label>
          <Dropdown
            value={draft.consentGiven}
            options={BOOL_OPTS}
            onChange={(e) => setDraft((d) => ({ ...d, consentGiven: e.value as string }))}
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label style={LS.label}>{tAb('addressBook.filter.hasEmail')}</label>
          <Dropdown
            value={draft.hasEmail}
            options={BOOL_OPTS}
            onChange={(e) => setDraft((d) => ({ ...d, hasEmail: e.value as string }))}
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label style={LS.label}>{tAb('addressBook.filter.hasPhone')}</label>
          <Dropdown
            value={draft.hasPhone}
            options={BOOL_OPTS}
            onChange={(e) => setDraft((d) => ({ ...d, hasPhone: e.value as string }))}
            style={{ width: '100%' }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            id="overdue-chk"
            type="checkbox"
            checked={draft.overdue}
            onChange={(e) => setDraft((d) => ({ ...d, overdue: e.target.checked }))}
          />
          <label htmlFor="overdue-chk" style={{ fontSize: 13, cursor: 'pointer' }}>{tAb('addressBook.filter.overdueOnly')}</label>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <Button label={tAb('addressBook.filter.apply')} onClick={() => onApply(draft)} style={{ flex: 1 }} />
          <Button label={tAb('addressBook.filter.reset')} severity="secondary" outlined onClick={reset} style={{ flex: 1 }} />
        </div>
      </div>
    </Sidebar>
  );
}

// ─── Export menu ──────────────────────────────────────────────────────────────

function ExportMenu({
  search,
  filters,
  selectedIds,
}: {
  search: string;
  filters: Filters;
  selectedIds: string[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const formats: Array<{ label: string; value: ExportFormat }> = [
    { label: 'CSV (generic)', value: 'csv' },
    { label: 'Excel (.xlsx)', value: 'xlsx' },
    { label: 'vCard (.vcf)', value: 'vcf' },
    { label: 'JSON', value: 'json' },
    { label: 'Gmail CSV', value: 'gmail-csv' },
    { label: 'Outlook CSV', value: 'outlook-csv' },
  ];

  function buildUrl(fmt: ExportFormat): string {
    return exportUrl(fmt, {
      search: search || undefined,
      tags: filters.tags.length ? filters.tags : undefined,
      contactTypeCt: filters.contactTypeCt || undefined,
      ids: selectedIds.length ? selectedIds : undefined,
    });
  }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <Button
        label="Export"
        icon="pi pi-download"
        severity="secondary"
        outlined
        onClick={() => setOpen((v) => !v)}
        size="small"
      />
      {open && (
        <div style={{
          position: 'absolute', right: 0, top: '100%', marginTop: 4, background: 'var(--color-bg)',
          border: '1px solid var(--color-border)', borderRadius: 8, zIndex: 100, minWidth: 180,
          boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
        }}>
          {formats.map((f) => (
            <a
              key={f.value}
              href={buildUrl(f.value)}
              download
              style={{
                display: 'block', padding: '8px 14px', fontSize: 13,
                color: 'var(--color-fg)', textDecoration: 'none',
              }}
              onClick={() => setOpen(false)}
            >
              {f.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Saved Searches panel ─────────────────────────────────────────────────────

function SavedSearchPanel({
  visible,
  onHide,
  onApply,
  currentSearch,
  currentFilters,
}: {
  visible: boolean;
  onHide: () => void;
  onApply: (name: string, filters: ListContactsOpts) => void;
  currentSearch: string;
  currentFilters: Filters;
}) {
  const tAb = useTranslations('dashboardPages');
  const [items, setItems] = useState<SavedSearch[]>([]);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    listSavedSearches().then(setItems).catch(() => setItems([]));
  }, [visible]);

  async function handleSave() {
    if (!saveName.trim()) return;
    setSaving(true);
    try {
      const s = await createSavedSearch({
        name: saveName.trim(),
        filters: {
          search: currentSearch || undefined,
          tags: currentFilters.tags.length ? currentFilters.tags : undefined,
          contactTypeCt: currentFilters.contactTypeCt || undefined,
          status: currentFilters.status !== '' ? currentFilters.status === 'true' : undefined,
          overdue: currentFilters.overdue || undefined,
          consentGiven: currentFilters.consentGiven !== '' ? currentFilters.consentGiven === 'true' : undefined,
        },
      });
      setItems((prev) => [s, ...prev]);
      setSaveName('');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    await deleteSavedSearch(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  }

  return (
    <Sidebar visible={visible} onHide={onHide} position="right" style={{ width: 340 }} header={tAb('addressBook.savedSearches.title')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <InputText
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder={tAb('addressBook.savedSearches.namePlaceholder')}
            style={{ flex: 1 }}
          />
          <Button label={tAb('addressBook.savedSearches.save')} onClick={handleSave} disabled={saving || !saveName.trim()} size="small" />
        </div>

        {items.length === 0 && <p style={{ color: 'var(--color-muted)', fontSize: 13, margin: 0 }}>{tAb('addressBook.savedSearches.empty')}</p>}
        {items.map((s) => (
          <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid var(--color-border)', paddingBottom: 8 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 500, fontSize: 13 }}>{s.name}</div>
              <div style={{ fontSize: 11, color: 'var(--color-muted)' }}>
                {Object.entries(s.filters as Record<string, unknown>).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${String(v)}`).join(' · ')}
              </div>
            </div>
            <Button
              icon="pi pi-play"
              size="small"
              text
              onClick={() => { onApply(s.name, s.filters as ListContactsOpts); onHide(); }}
              tooltip="Apply"
            />
            <Button
              icon="pi pi-trash"
              size="small"
              text
              severity="danger"
              onClick={() => handleDelete(s.id)}
              tooltip="Delete"
            />
          </div>
        ))}
      </div>
    </Sidebar>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function AddressBookClient() {
  const router = useRouter();
  const t = useTranslations('dashboardPages');
  const toast = useToast();

  const [items, setItems] = useState<Contact[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [cardView, setCardView] = useState(false);
  const [selected, setSelected] = useState<Contact[]>([]);
  const [allSelected, setAllSelected] = useState(false);
  const [showFilterSidebar, setShowFilterSidebar] = useState(false);
  const [showSavedSearches, setShowSavedSearches] = useState(false);
  const [allTags, setAllTags] = useState<string[]>([]);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [quickFilter, setQuickFilter] = useState<'all' | 'active' | 'vip' | 'overdue' | 'noemail'>('all');
  const [editModal, setEditModal] = useState<{ visible: boolean; contact: Contact | null }>({ visible: false, contact: null });

  const visibleItems = useMemo(() => {
    if (quickFilter === 'active') return items.filter((c) => c.status);
    if (quickFilter === 'vip') return items.filter((c) => Array.isArray(c.tags) && (c.tags as string[]).includes('VIP'));
    if (quickFilter === 'overdue') return items.filter((c) => c.followUpAt && new Date(c.followUpAt) < new Date());
    if (quickFilter === 'noemail') return items.filter((c) => !c.email && !(Array.isArray(c.emails) && (c.emails as string[]).length));
    return items;
  }, [items, quickFilter]);

  // ── keyboard shortcuts ──
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'n' || e.key === 'N') setEditModal({ visible: true, contact: null });
      if (e.key === '/') {
        e.preventDefault();
        document.getElementById('ab-search')?.focus();
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [router]);

  // ── load tags once ──
  useEffect(() => { listTags().then(setAllTags).catch(() => {}); }, []);

  // Office filter when deep-linked from an office profile (?officeId=…). Snapshot
  // once on mount so a later URL change can't silently drop it.
  const searchParams = useSearchParams();
  const [officeIdParam] = useState<string | undefined>(() => searchParams.get('officeId') ?? undefined);

  const buildOpts = useCallback((): ListContactsOpts => ({
    search: search || undefined,
    tags: filters.tags.length ? filters.tags : undefined,
    contactTypeCt: filters.contactTypeCt || undefined,
    status: filters.status !== '' ? filters.status === 'true' : undefined,
    overdue: filters.overdue || undefined,
    consentGiven: filters.consentGiven !== '' ? filters.consentGiven === 'true' : undefined,
    hasEmail: filters.hasEmail !== '' ? filters.hasEmail === 'true' : undefined,
    hasPhone: filters.hasPhone !== '' ? filters.hasPhone === 'true' : undefined,
    // Pre-filter by office when deep-linked from an office profile (?officeId=…).
    officeId: officeIdParam,
  }), [search, filters, officeIdParam]);

  const load = useCallback(async (cursor?: string, append = false) => {
    setLoading(true);
    try {
      const result = await listContacts({ ...buildOpts(), cursor, limit: 50 });
      setItems((prev) => append ? [...prev, ...result.items] : result.items);
      setNextCursor(result.nextCursor);
      if (!append) setSelected([]);
    } catch {
      toast.error(t('addressBook.errorLoading'));
    } finally {
      setLoading(false);
    }
  }, [buildOpts]);

  // debounce search
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => { void load(); }, 350);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, filters]);

  function applyFilters(f: Filters) {
    setFilters(f);
    setShowFilterSidebar(false);
  }

  function applySavedSearch(_name: string, opts: ListContactsOpts) {
    setSearch(opts.search ?? '');
    setFilters({
      tags: (opts.tags as string[] | undefined) ?? [],
      contactTypeCt: opts.contactTypeCt ?? '',
      status: opts.status !== undefined ? String(opts.status) : '',
      overdue: opts.overdue ?? false,
      consentGiven: '',
      hasEmail: '',
      hasPhone: '',
    });
  }

  async function handleDelete(id: string) {
    confirmDialog({
      message: t('addressBook.deleteConfirm'),
      header: t('addressBook.deleteHeader'),
      icon: 'pi pi-exclamation-triangle',
      accept: async () => {
        try {
          await deleteContact(id);
          setItems((prev) => prev.filter((x) => x.id !== id));
          setSelected((prev) => prev.filter((x) => x.id !== id));
          toast.success(t('addressBook.deleted'));
        } catch {
          toast.error(t('addressBook.deleteFailed'));
        }
      },
    });
  }

  async function handleBulkDelete() {
    if (!selected.length) return;
    confirmDialog({
      message: t('addressBook.bulkDeleteConfirm', { count: selected.length }),
      header: t('addressBook.bulkDeleteHeader'),
      icon: 'pi pi-exclamation-triangle',
      accept: async () => {
        const ids = selected.map((c) => c.id);
        try {
          await Promise.all(ids.map((id) => deleteContact(id)));
          setItems((prev) => prev.filter((x) => !ids.includes(x.id)));
          setSelected([]);
          toast.success(t('addressBook.bulkDeleted', { count: ids.length }));
        } catch {
          toast.error(t('addressBook.bulkDeleteFailed'));
        }
      },
    });
  }

  const activeFilterCount = filters.tags.length
    + (filters.contactTypeCt ? 1 : 0)
    + (filters.status ? 1 : 0)
    + (filters.overdue ? 1 : 0)
    + (filters.consentGiven ? 1 : 0)
    + (filters.hasEmail ? 1 : 0)
    + (filters.hasPhone ? 1 : 0);

  // ── DataTable column templates ──
  const nameBody = (c: Contact) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <Avatar hash={c.gravatarHash} name={`${c.firstName} ${c.lastName}`} size={36} status={c.status} />
      <div>
        <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--color-fg)', lineHeight: 1.3 }}>
          {c.firstName} {c.lastName}
        </div>
        {c.jobCt && <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 1 }}>{c.jobCt}</div>}
      </div>
    </div>
  );

  const emailsBody = (c: Contact) => {
    const emails = Array.isArray(c.emails) ? c.emails as string[] : c.email ? [c.email] : [];
    return emails[0] ? (
      <a
        href={`mailto:${emails[0]}`}
        onClick={(e) => e.stopPropagation()}
        style={{ color: 'var(--color-primary)', fontSize: 13, textDecoration: 'none' }}
        onMouseEnter={(e) => { (e.target as HTMLElement).style.textDecoration = 'underline'; }}
        onMouseLeave={(e) => { (e.target as HTMLElement).style.textDecoration = 'none'; }}
      >
        {emails[0]}
      </a>
    ) : <span style={{ color: 'var(--color-muted)', fontSize: 13 }}>—</span>;
  };

  const phonesBody = (c: Contact) => {
    const phones = Array.isArray(c.phones) ? c.phones as string[] : c.phone ? [c.phone] : [];
    return <span style={{ fontSize: 13 }}>{phones[0] ?? '—'}</span>;
  };

  const tagsBody = (c: Contact) => {
    const tags = Array.isArray(c.tags) ? c.tags as string[] : [];
    return <TagChips tags={tags} />;
  };

  const completenessBody = (c: Contact) => <CompletenessBar contact={c} width={72} />;

  const followUpBody = (c: Contact) => {
    if (!c.followUpAt) return <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>—</span>;
    const d = new Date(c.followUpAt);
    const overdue = d < new Date();
    const formatted = d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
    return (
      <span style={{
        fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3,
        color: overdue ? '#dc2626' : 'var(--color-fg)', fontWeight: overdue ? 600 : 400,
      }}>
        {overdue && <i className="pi pi-exclamation-circle" style={{ fontSize: 11, color: '#dc2626' }} />}
        {formatted}
      </span>
    );
  };

  const actionsBody = (c: Contact) => (
    <div className="row-actions" style={{ display: 'flex', gap: 2 }}>
      <Button
        icon="pi pi-eye"
        rounded
        text
        size="small"
        severity="secondary"
        onClick={(e) => { e.stopPropagation(); router.push(`/address-book/${c.id}`); }}
        style={{ width: '1.85rem', height: '1.85rem' }}
        tooltip={t('addressBook.view')}
      />
      <Button
        icon="pi pi-pencil"
        rounded
        text
        size="small"
        severity="secondary"
        onClick={(e) => { e.stopPropagation(); setEditModal({ visible: true, contact: c }); }}
        style={{ width: '1.85rem', height: '1.85rem' }}
        tooltip={t('addressBook.edit')}
      />
      <Button
        icon="pi pi-trash"
        rounded
        text
        size="small"
        severity="danger"
        onClick={(e) => { e.stopPropagation(); handleDelete(c.id); }}
        style={{ width: '1.85rem', height: '1.85rem' }}
        tooltip={t('addressBook.delete')}
      />
    </div>
  );

  const selectedIds = selected.map((c) => c.id);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', padding: '20px 20px 0', boxSizing: 'border-box' }}>
      <style>{`
        .p-datatable-tbody > tr .row-actions { opacity: 0.3; transition: opacity 0.15s; }
        .p-datatable-tbody > tr:hover .row-actions { opacity: 1; }
      `}</style>
      <ConfirmDialog pt={{ root: { className: "g-confirm" } }} />

      {/* ── Page header ── */}
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 10 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{t('addressBook.title')}</h1>
          <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--color-muted)' }}>
            {items.length} {t('addressBook.contacts')} · {items.filter((c) => c.status).length} {t('addressBook.active')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button
            label={t('addressBook.importAction')}
            icon="pi pi-upload"
            severity="secondary"
            outlined
            size="small"
            onClick={() => router.push('/admin/import?entityType=address_book')}
          />
          <Button
            label={t('addressBook.qualityAction')}
            icon="pi pi-chart-bar"
            severity="secondary"
            outlined
            size="small"
            onClick={() => router.push('/address-book/quality')}
          />
          <Button
            label={t('addressBook.newContact')}
            icon="pi pi-plus"
            size="small"
            onClick={() => setEditModal({ visible: true, contact: null })}
          />
        </div>
      </div>

      {/* ── Toolbar + chips (fixed) ── */}
      <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 10 }}>
      {/* ── Toolbar ── */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span className="p-input-icon-left" style={{ flex: 1, minWidth: 200, position: 'relative' }}>
          <i className="pi pi-search" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', zIndex: 1, color: 'var(--color-muted)' }} />
          <InputText
            id="ab-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('addressBook.searchPlaceholder')}
            style={{ width: '100%', paddingLeft: 36 }}
          />
        </span>
        <div style={{ display: 'flex' }}>
          <Button
            label={t('addressBook.viewTable')}
            icon="pi pi-list"
            severity="secondary"
            outlined={cardView}
            size="small"
            onClick={() => setCardView(false)}
            style={{ borderRadius: '4px 0 0 4px', borderRight: cardView ? undefined : 'none' }}
          />
          <Button
            label={t('addressBook.viewCards')}
            icon="pi pi-th-large"
            severity="secondary"
            outlined={!cardView}
            size="small"
            onClick={() => setCardView(true)}
            style={{ borderRadius: '0 4px 4px 0' }}
          />
        </div>
      </div>

      {/* ── Quick filter chips ── */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {(
          [
            { key: 'all',     label: t('addressBook.quickFilterAll'),     count: items.length,                                                                          icon: 'pi-users' },
            { key: 'active',  label: t('addressBook.quickFilterActive'),  count: items.filter((c) => c.status).length,                                                  icon: 'pi-check-circle' },
            { key: 'vip',     label: t('addressBook.quickFilterVIP'),     count: items.filter((c) => Array.isArray(c.tags) && (c.tags as string[]).map((x: string) => x.toUpperCase()).includes('VIP')).length, icon: 'pi-star-fill' },
            { key: 'overdue', label: t('addressBook.quickFilterOverdue'), count: items.filter((c) => c.followUpAt && new Date(c.followUpAt) < new Date()).length,        icon: 'pi-clock' },
            { key: 'noemail', label: t('addressBook.quickFilterNoEmail'), count: items.filter((c) => !c.email && !(Array.isArray(c.emails) && (c.emails as string[]).length)).length, icon: 'pi-envelope' },
          ] as const
        ).map(({ key, label, count, icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setQuickFilter(key)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '5px 12px', borderRadius: 20, fontSize: 13, cursor: 'pointer',
              border: quickFilter === key ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
              background: quickFilter === key ? 'var(--color-primary)' : 'transparent',
              color: quickFilter === key ? 'var(--color-primary-fg)' : 'var(--color-fg)',
              fontWeight: quickFilter === key ? 600 : 400,
              transition: 'all 0.15s',
            }}
          >
            <i className={`pi ${icon}`} style={{ fontSize: 12 }} />
            {label}
            <span style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              minWidth: 20, height: 20, borderRadius: 10, fontSize: 11, fontWeight: 600,
              background: quickFilter === key ? 'rgba(255,255,255,0.25)' : 'var(--color-border)',
              color: quickFilter === key ? 'var(--color-primary-fg)' : 'var(--color-muted)',
              padding: '0 4px',
            }}>
              {count}
            </span>
          </button>
        ))}
        <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--color-muted)', whiteSpace: 'nowrap' }}>
          {visibleItems.length} {t('addressBook.resultsCount')}
        </span>
      </div>

      {/* ── Bulk action bar ── */}
      {selected.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px',
          background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8,
        }}>
          <span style={{ fontSize: 13, fontWeight: 500 }}>{t('addressBook.selectedCount', { count: selected.length })}</span>
          <Button label={t('addressBook.deleteSelected')} icon="pi pi-trash" severity="danger" size="small" onClick={handleBulkDelete} />
          <ExportMenu search={search} filters={filters} selectedIds={selectedIds} />
          <button type="button" style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-muted)', fontSize: 13 }} onClick={() => setSelected([])}>
            {t('addressBook.clearSelection')}
          </button>
        </div>
      )}
      </div>{/* end fixed toolbar+chips section */}

      {/* ── Card grid / DataTable (scrollable) ── */}
      {loading && items.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <ProgressSpinner style={{ width: 52, height: 52 }} strokeWidth="3" />
        </div>
      ) : cardView ? (
        <div style={{ flex: 1, overflow: 'auto', paddingBottom: 20 }}>
          {!loading && items.length === 0 && <p style={{ color: 'var(--color-muted)', fontSize: 14 }}>{t('addressBook.empty')}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
            {visibleItems.map((c) => (
              <ContactCard
                key={c.id}
                contact={c}
                selected={selectedIds.includes(c.id)}
                onToggleSelect={() => setSelected((prev) =>
                  prev.find((x) => x.id === c.id) ? prev.filter((x) => x.id !== c.id) : [...prev, c]
                )}
                onDelete={() => handleDelete(c.id)}
              />
            ))}
          </div>
          {nextCursor && (
            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <Button
                label={t('addressBook.loadMore')}
                severity="secondary"
                outlined
                onClick={() => load(nextCursor, true)}
                loading={loading}
              />
            </div>
          )}
        </div>
      ) : (
        /* ── DataTable ── */
        <DataTable
          value={visibleItems}
          loading={loading && items.length > 0}
          selectionMode="multiple"
          selection={selected}
          onSelectionChange={(e: DataTableSelectionMultipleChangeEvent<Contact[]>) => setSelected(e.value)}
          selectAll={allSelected}
          onSelectAllChange={(e: DataTableSelectAllChangeEvent) => {
            setAllSelected(e.checked);
            setSelected(e.checked ? visibleItems : []);
          }}
          dataKey="id"
          emptyMessage={t('addressBook.empty')}
          rowHover
          size="small"
          scrollable
          scrollHeight="flex"
          onRowClick={(e) => router.push(`/address-book/${(e.data as Contact).id}`)}
          paginator
          rows={10}
          rowsPerPageOptions={[10, 25, 50]}
          paginatorTemplate="RowsPerPageDropdown FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink CurrentPageReport"
          currentPageReportTemplate={`${t('addressBook.paginatorShowing')} {first}–{last} ${t('addressBook.paginatorOf')} {totalRecords}`}
          style={{ flex: 1 }}
        >
          <Column selectionMode="multiple" style={{ width: 40 }} />
          <Column header={t('addressBook.colContact')} body={nameBody} style={{ minWidth: 200 }} />
          <Column field="organization" header={t('addressBook.colOrganization')} style={{ minWidth: 140 }} body={(c: Contact) => <span style={{ fontSize: 13 }}>{c.organization ?? '—'}</span>} />
          <Column header={t('addressBook.colEmail')} body={emailsBody} style={{ minWidth: 190 }} />
          <Column header={t('addressBook.colPhone')} body={phonesBody} style={{ minWidth: 130 }} />
          <Column header={t('addressBook.colTags')} body={tagsBody} style={{ minWidth: 180 }} />
          <Column header={t('addressBook.colQuality')} body={completenessBody} style={{ minWidth: 120 }} />
          <Column header={t('addressBook.colFollowUp')} body={followUpBody} style={{ minWidth: 100 }} />
          <Column header="" body={actionsBody} style={{ minWidth: 120, width: 120 }} frozen alignFrozen="right" />
        </DataTable>
      )}

      {/* ── Sidebars ── */}
      <FilterSidebar
        visible={showFilterSidebar}
        onHide={() => setShowFilterSidebar(false)}
        filters={filters}
        allTags={allTags}
        onApply={applyFilters}
      />

      <SavedSearchPanel
        visible={showSavedSearches}
        onHide={() => setShowSavedSearches(false)}
        onApply={applySavedSearch}
        currentSearch={search}
        currentFilters={filters}
      />

      {/* ── Contact form modal (new / edit) ── */}
      <AppDialog
        visible={editModal.visible}
        onHide={() => setEditModal({ visible: false, contact: null })}
        header={editModal.contact ? t('addressBook.editContact') : t('addressBook.newContact')}
        style={{ width: '640px', maxWidth: '95vw' }}
        modal
        dismissableMask
        closeOnEscape
      >
        {editModal.visible && (
          <ContactForm
            key={editModal.contact?.id ?? 'new'}
            initial={editModal.contact ?? undefined}
            onSave={(saved) => {
              setItems((prev) => {
                const idx = prev.findIndex((x) => x.id === saved.id);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = saved;
                  return next;
                }
                return [saved, ...prev];
              });
              setEditModal({ visible: false, contact: null });
              toast.success(editModal.contact ? t('addressBook.savedContact') : t('addressBook.createdContact'));
            }}
            onCancel={() => setEditModal({ visible: false, contact: null })}
          />
        )}
      </AppDialog>
    </div>
  );
}

// ─── Style constants ──────────────────────────────────────────────────────────

const CS: Record<string, React.CSSProperties> = {
  tableBtn: {
    display: 'inline-block', padding: '3px 8px', fontSize: 12, borderRadius: 4,
    border: '1px solid var(--color-border)', color: 'var(--color-fg)', textDecoration: 'none',
  },
  tableDel: {
    padding: '3px 8px', fontSize: 12, borderRadius: 4,
    border: '1px solid #fca5a5', color: '#dc2626', background: 'transparent', cursor: 'pointer',
  },
  cardBtn: {
    display: 'inline-block', padding: '4px 10px', fontSize: 12, borderRadius: 6,
    border: '1px solid var(--color-border)', color: 'var(--color-fg)', textDecoration: 'none', flex: 1, textAlign: 'center',
  },
  cardDel: {
    padding: '4px 10px', fontSize: 12, borderRadius: 6,
    border: '1px solid #fca5a5', color: '#dc2626', background: 'transparent', cursor: 'pointer', flex: 1,
  },
  importBtn: {
    display: 'inline-flex', alignItems: 'center', padding: '6px 12px', fontSize: 13,
    border: '1px solid var(--color-border)', borderRadius: 6, color: 'var(--color-fg)',
    textDecoration: 'none', background: 'transparent',
  },
};

const LS: Record<string, React.CSSProperties> = {
  label: { display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500, color: 'var(--color-muted)' },
};
