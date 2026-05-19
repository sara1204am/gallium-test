'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  getAdminUser,
  updateAdminUser,
  deactivateAdminUser,
  addUserRole,
  removeUserRole,
  addUserOffice,
  removeUserOffice,
  listRoles,
  type AdminUserRow,
  type RoleRow,
} from '@/lib/api/admin-user';
import { ApiError } from '@/lib/api/client';

type Tab = 'profile' | 'roles' | 'offices';

export default function AdminUserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const t = useTranslations('adminPages');

  const formatError = useFormatError();
  const [user, setUser] = useState<AdminUserRow | null>(null);
  const [allRoles, setAllRoles] = useState<RoleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('profile');

  async function reload() {
    setLoading(true);
    setError(null);
    try {
      const [u, r] = await Promise.all([getAdminUser(id), listRoles()]);
      setUser(u);
      setAllRoles(r);
    } catch (e) {
      setError(formatError(e));
    } finally {
      setLoading(false);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload is intentionally excluded — called once on mount
  useEffect(() => { reload(); }, []);

  if (loading) return <main style={styles.page}><p style={styles.muted}>{t('users.detail.loading')}</p></main>;
  if (error || !user) return (
    <main style={styles.page}>
      <p style={styles.errorBox}>{error ?? t('users.detail.notFound')}</p>
      <Link href="/admin/users" style={styles.back}>{t('users.detail.backToUsers')}</Link>
    </main>
  );

  const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || user.id;

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/admin/users">{t('users.breadcrumb')}</Link> / {displayName}
        </p>
        <h1 style={styles.title}>{displayName}</h1>
        <p style={styles.sub}>{user.email}</p>
      </header>

      <div style={styles.tabs}>
        {(['profile', 'roles', 'offices'] as Tab[]).map((tabKey) => (
          <button
            key={tabKey}
            type="button"
            style={{ ...styles.tab, ...(tab === tabKey ? styles.tabActive : {}) }}
            onClick={() => setTab(tabKey)}
          >
            {t(`users.detail.tabs.${tabKey}` as 'users.detail.tabs.profile' | 'users.detail.tabs.roles' | 'users.detail.tabs.offices')}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <ProfileTab user={user} onSaved={reload} onDeactivated={() => router.push('/admin/users')} />
      )}
      {tab === 'roles' && (
        <RolesTab user={user} allRoles={allRoles} onChanged={reload} />
      )}
      {tab === 'offices' && (
        <OfficesTab user={user} onChanged={reload} />
      )}
    </main>
  );
}

function ProfileTab({ user, onSaved, onDeactivated }: { user: AdminUserRow; onSaved: () => void; onDeactivated: () => void }) {
  const t = useTranslations('adminPages');
  const formatError = useFormatError();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState(user.firstName ?? '');
  const [lastName, setLastName] = useState(user.lastName ?? '');
  const [email, setEmail] = useState(user.email ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await updateAdminUser(user.id, {
        firstName: firstName || undefined,
        lastName: lastName || undefined,
        email: email || undefined,
      });
      onSaved();
    } catch (e) {
      setError(formatError(e));
    } finally {
      setSaving(false);
    }
  }

  async function onDeactivate() {
    try {
      await deactivateAdminUser(user.id);
      onDeactivated();
    } catch (e) {
      setError(formatError(e));
    }
  }

  return (
    <div style={styles.tabContent}>
      <form onSubmit={onSubmit} style={styles.form}>
        <fieldset style={styles.fieldset}>
          <legend style={styles.legend}>{t('users.detail.profile.identity')}</legend>
          <div style={styles.row2}>
            <Field label={t('users.detail.profile.firstName')}>
              <input style={styles.input} value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={100} />
            </Field>
            <Field label={t('users.detail.profile.lastName')}>
              <input style={styles.input} value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={100} />
            </Field>
          </div>
          <Field label={t('users.detail.profile.email')}>
            <input type="email" style={styles.input} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={100} />
          </Field>
        </fieldset>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>
            {t('users.detail.profile.statusLabel')}: <strong>{user.status ?? '—'}</strong>
          </span>
          <span style={{ flex: 1 }} />
          {user.status !== 'inactive' && !confirmDelete && (
            <button type="button" style={styles.dangerBtn} onClick={() => setConfirmDelete(true)}>
              {t('users.detail.profile.deactivateAccount')}
            </button>
          )}
          {confirmDelete && (
            <>
              <span style={{ fontSize: 13, color: 'var(--color-danger, #dc2626)' }}>{t('users.detail.profile.confirmDeactivation')}</span>
              <button type="button" style={styles.dangerBtn} onClick={onDeactivate}>{t('users.detail.profile.yesDeactivate')}</button>
              <button type="button" style={styles.cancelBtn} onClick={() => setConfirmDelete(false)}>{t('users.detail.profile.cancel')}</button>
            </>
          )}
        </div>

        {error && <div style={styles.errorBox}>{error}</div>}

        <div style={styles.actions}>
          <Link href="/admin/users" style={styles.cancelLink}>{t('users.detail.profile.cancel')}</Link>
          <button type="submit" style={styles.primary} disabled={saving}>
            {saving ? t('users.detail.profile.saving') : t('users.detail.profile.saveChanges')}
          </button>
        </div>
      </form>
    </div>
  );
}

function RolesTab({ user, allRoles, onChanged }: { user: AdminUserRow; allRoles: RoleRow[]; onChanged: () => void }) {
  const t = useTranslations('adminPages');
  const formatError = useFormatError();
  const [addRoleId, setAddRoleId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const assignedIds = new Set(user.roles.map((r) => r.id));
  const available = allRoles.filter((r) => !assignedIds.has(r.id));

  async function onAdd() {
    if (!addRoleId) return;
    setSaving(true);
    setError(null);
    try {
      await addUserRole(user.id, addRoleId);
      setAddRoleId('');
      onChanged();
    } catch (e) {
      setError(formatError(e));
    } finally {
      setSaving(false);
    }
  }

  async function onRemove(roleId: string) {
    setError(null);
    try {
      await removeUserRole(user.id, roleId);
      onChanged();
    } catch (e) {
      setError(formatError(e));
    }
  }

  return (
    <div style={styles.tabContent}>
      {error && <div style={styles.errorBox}>{error}</div>}
      <div style={styles.listSection}>
        <h3 style={styles.listTitle}>{t('users.detail.roles.assignedRoles')}</h3>
        {user.roles.length === 0 && <p style={styles.muted}>{t('users.detail.roles.noRoles')}</p>}
        {user.roles.map((r) => (
          <div key={r.id} style={styles.listItem}>
            <span style={styles.listLabel}>{r.name}</span>
            <button type="button" style={styles.removeBtn} onClick={() => onRemove(r.id)}>{t('users.detail.roles.remove')}</button>
          </div>
        ))}
      </div>
      {available.length > 0 && (
        <div style={styles.addRow}>
          <select style={styles.input} value={addRoleId} onChange={(e) => setAddRoleId(e.target.value)}>
            <option value="">{t('users.detail.roles.selectRole')}</option>
            {available.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <button type="button" style={styles.primary} onClick={onAdd} disabled={!addRoleId || saving}>
            {saving ? t('users.detail.roles.adding') : t('users.detail.roles.addRole')}
          </button>
        </div>
      )}
    </div>
  );
}

function OfficesTab({ user, onChanged }: { user: AdminUserRow; onChanged: () => void }) {
  const t = useTranslations('adminPages');
  const formatError = useFormatError();
  const [officeId, setOfficeId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onAdd() {
    if (!officeId.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await addUserOffice(user.id, officeId.trim());
      setOfficeId('');
      onChanged();
    } catch (e) {
      setError(formatError(e));
    } finally {
      setSaving(false);
    }
  }

  async function onRemove(oid: string) {
    setError(null);
    try {
      await removeUserOffice(user.id, oid);
      onChanged();
    } catch (e) {
      setError(formatError(e));
    }
  }

  return (
    <div style={styles.tabContent}>
      {error && <div style={styles.errorBox}>{error}</div>}
      <div style={styles.listSection}>
        <h3 style={styles.listTitle}>{t('users.detail.offices.assignedOffices')}</h3>
        {user.offices.length === 0 && <p style={styles.muted}>{t('users.detail.offices.noOffices')}</p>}
        {user.offices.map((o) => (
          <div key={o.id} style={styles.listItem}>
            <span style={styles.listLabel}>
              <code style={styles.code}>{o.code}</code>
              {o.name && <span style={{ marginLeft: 8, color: 'var(--color-muted)' }}>{o.name}</span>}
            </span>
            <button type="button" style={styles.removeBtn} onClick={() => onRemove(o.id)}>{t('users.detail.offices.remove')}</button>
          </div>
        ))}
      </div>
      <div style={styles.addRow}>
        <input
          style={{ ...styles.input, flex: 1 }}
          value={officeId}
          onChange={(e) => setOfficeId(e.target.value)}
          placeholder={t('users.detail.offices.officeUuidPlaceholder')}
          maxLength={50}
        />
        <button type="button" style={styles.primary} onClick={onAdd} disabled={!officeId.trim() || saving}>
          {saving ? t('users.detail.offices.adding') : t('users.detail.offices.addOffice')}
        </button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={styles.field}>
      <span style={styles.fieldLabel}>{label}</span>
      {children}
    </label>
  );
}

function useFormatError() {
  const t = useTranslations('adminPages');
  return function formatError(e: unknown): string {
    if (e instanceof ApiError) {
      if (e.status === 403) return t('users.detail.errors.noPermission');
      if (e.code === 'cannot_deactivate_self') return t('users.detail.errors.cannotDeactivateSelf');
      if (e.code === 'not_found') return t('users.detail.errors.notFound');
      return t('users.detail.errors.generic', { code: e.code, status: e.status });
    }
    return e instanceof Error ? e.message : t('users.detail.errors.unknown');
  };
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 16 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  back: { fontSize: 13, color: 'var(--color-primary)' },
  tabs: { display: 'flex', gap: 0, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  tab: { background: 'none', border: 'none', borderBottom: '2px solid transparent', padding: '8px 16px', fontSize: 14, cursor: 'pointer', color: 'var(--color-muted)' },
  tabActive: { borderBottomColor: 'var(--color-primary)', color: 'var(--color-fg)', fontWeight: 500 },
  tabContent: { display: 'flex', flexDirection: 'column', gap: 20 },
  form: { display: 'flex', flexDirection: 'column', gap: 20 },
  fieldset: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 },
  legend: { padding: '0 6px', fontSize: 13, fontWeight: 600, color: 'var(--color-muted)' },
  row2: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  fieldLabel: { fontSize: 13, color: 'var(--color-muted)' },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box', background: 'var(--color-surface, #fff)' },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  errorBox: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  actions: { display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 },
  cancelLink: { padding: '8px 14px', fontSize: 14, color: 'var(--color-fg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  dangerBtn: { background: 'transparent', border: '1px solid var(--color-danger, #dc2626)', borderRadius: 'var(--radius)', padding: '6px 12px', fontSize: 13, cursor: 'pointer', color: 'var(--color-danger, #dc2626)' },
  cancelBtn: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 12px', fontSize: 13, cursor: 'pointer' },
  listSection: { display: 'flex', flexDirection: 'column', gap: 8 },
  listTitle: { margin: 0, fontSize: 14, fontWeight: 600 },
  listItem: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', fontSize: 14 },
  listLabel: { display: 'flex', alignItems: 'center' },
  removeBtn: { background: 'transparent', border: 'none', fontSize: 13, cursor: 'pointer', color: 'var(--color-danger, #dc2626)', padding: '2px 6px' },
  addRow: { display: 'flex', gap: 8, alignItems: 'center' },
  code: { fontFamily: 'monospace', background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 4, padding: '2px 6px', fontSize: 13 },
};
