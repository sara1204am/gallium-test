'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

interface ListingRow {
  id: string;
  title: string;
  summary: string | null;
  tags: string[];
  status: string;
  publishedVersion: number;
  aiQualityScore: number | null;
  aiGapsJson: unknown;
  aiDuplicateOf: string | null;
  formDefinition: { id: string; slug: string; name: string; version: number };
  _count: { assignments: number };
}

interface ListingDetail extends ListingRow {
  formDefinition: ListingRow['formDefinition'] & { fields: unknown; description: string | null };
  assignments: { id: string; scopeKind: string; scopeValue: string | null; pinnedVersion: number; createdAt: string }[];
  duplicateOf: { id: string; title: string } | null;
  upgradeAvailable: boolean;
}

export function MarketplaceClient() {
  const t = useTranslations('adminPages');
  const [listings, setListings] = useState<ListingRow[]>([]);
  const [active, setActive] = useState<ListingDetail | null>(null);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Publish form state
  const [formDefinitionId, setFormDefinitionId] = useState('');
  const [publishTitle, setPublishTitle] = useState('');

  // Assign form state
  const [scopeKind, setScopeKind] = useState<'office' | 'role' | 'portal' | 'global'>('office');
  const [scopeValue, setScopeValue] = useState('');

  const reload = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (tag) params.set('tag', tag);
    const res = await fetch(`/api/admin/marketplace?${params.toString()}`, { credentials: 'include' });
    if (!res.ok) { setNotice(`Load failed: ${res.status}`); return; }
    const body = (await res.json()) as { listings: ListingRow[] };
    setListings(body.listings);
  }, [q, tag]);

  useEffect(() => { void reload(); }, [reload]);

  const open = async (id: string) => {
    const res = await fetch(`/api/admin/marketplace/${id}`, { credentials: 'include' });
    if (!res.ok) { setNotice(`Load detail failed: ${res.status}`); return; }
    setActive((await res.json()) as ListingDetail);
  };

  const publish = async () => {
    if (!formDefinitionId.trim()) { setNotice('Form id required'); return; }
    setBusy('publish');
    try {
      const res = await fetch('/api/admin/marketplace', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ formDefinitionId, title: publishTitle || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.code ?? `http_${res.status}`);
      setFormDefinitionId(''); setPublishTitle('');
      await reload();
      await open(body.id);
      setNotice(t('marketplace.notices.published'));
    } catch (e) {
      setNotice(t('marketplace.notices.publishFailed', { msg: (e as Error).message }));
    } finally { setBusy(null); }
  };

  const assign = async () => {
    if (!active) return;
    if (scopeKind !== 'global' && !scopeValue.trim()) { setNotice('scopeValue required for non-global'); return; }
    setBusy('assign');
    try {
      const res = await fetch(`/api/admin/marketplace/${active.id}/assign`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ scopeKind, scopeValue: scopeKind === 'global' ? null : scopeValue }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.code ?? `http_${res.status}`);
      setScopeValue('');
      await open(active.id);
      setNotice(t('marketplace.notices.assigned'));
    } catch (e) {
      setNotice(t('marketplace.notices.assignFailed', { msg: (e as Error).message }));
    } finally { setBusy(null); }
  };

  const exportListing = () => {
    if (!active) return;
    window.location.href = `/api/admin/marketplace/${active.id}/export`;
  };

  const importListing = async () => {
    const text = prompt('Paste .ga10form JSON:');
    if (!text) return;
    setBusy('import');
    try {
      const payload = JSON.parse(text);
      const res = await fetch('/api/admin/marketplace/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ payload, forceNewSlug: true }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.code ?? `http_${res.status}`);
      await reload();
      setNotice(t('marketplace.notices.imported'));
    } catch (e) {
      setNotice(t('marketplace.notices.importFailed', { msg: (e as Error).message }));
    } finally { setBusy(null); }
  };

  const gaps = Array.isArray(active?.aiGapsJson) ? (active!.aiGapsJson as string[]) : [];

  return (
    <div style={styles.layout}>
      <aside style={styles.left}>
        <h2 style={styles.h2}>{t('marketplace.publish')}</h2>
        <input style={styles.input} placeholder="form_definition id" value={formDefinitionId} onChange={(e) => setFormDefinitionId(e.target.value)} />
        <input style={styles.input} placeholder={t('marketplace.titleOptional')} value={publishTitle} onChange={(e) => setPublishTitle(e.target.value)} />
        <button type="button" onClick={publish} disabled={busy === 'publish'} style={styles.primary}>
          {busy === 'publish' ? t('marketplace.publishing') : t('marketplace.publishWithAi')}
        </button>
        <button type="button" onClick={importListing} disabled={busy === 'import'} style={styles.secondary}>
          {t('marketplace.importFile')}
        </button>

        <h2 style={{ ...styles.h2, marginTop: 24 }}>{t('marketplace.browse')}</h2>
        <input style={styles.input} placeholder="Search title/summary" value={q} onChange={(e) => setQ(e.target.value)} />
        <input style={styles.input} placeholder="Tag filter" value={tag} onChange={(e) => setTag(e.target.value)} />
        <ul style={styles.list}>
          {listings.map((l) => (
            <li key={l.id}>
              <button type="button" onClick={() => open(l.id)} style={{ ...styles.cardBtn, ...(active?.id === l.id ? styles.cardActive : {}) }}>
                <strong>{l.title}</strong>
                <span style={styles.meta}>
                  v{l.publishedVersion} · {l._count.assignments} assign{l._count.assignments === 1 ? '' : 's'}
                  {l.aiQualityScore != null && ` · q=${l.aiQualityScore.toFixed(2)}`}
                  {l.aiDuplicateOf && ' · dup'}
                </span>
                <span style={styles.tags}>{l.tags.slice(0, 5).join(' · ') || '—'}</span>
              </button>
            </li>
          ))}
          {listings.length === 0 && <li style={styles.meta}>{t('marketplace.noListings')}</li>}
        </ul>
      </aside>

      <section style={styles.right}>
        {!active ? (
          <p style={{ color: 'var(--color-muted)' }}>{t('marketplace.selectOrPublish')}</p>
        ) : (
          <>
            <header>
              <h2 style={styles.h2title}>{active.title}</h2>
              <p style={styles.subtle}>
                {active.formDefinition.slug} · v{active.publishedVersion} (current form v{active.formDefinition.version})
                {active.upgradeAvailable && <strong style={{ color: 'var(--color-warning, #d68800)' }}> · {t('marketplace.upgradeAvailable')}</strong>}
              </p>
            </header>

            {active.summary && <p>{active.summary}</p>}

            <fieldset style={styles.fieldset}>
              <legend style={styles.legend}>{t('marketplace.aiSignals')}</legend>
              <p>quality: {active.aiQualityScore?.toFixed(2) ?? '—'}</p>
              {active.duplicateOf && <p>Possible duplicate of: <strong>{active.duplicateOf.title}</strong></p>}
              {gaps.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{gaps.map((g, i) => <li key={i}>{g}</li>)}</ul>}
            </fieldset>

            <fieldset style={styles.fieldset}>
              <legend style={styles.legend}>{t('marketplace.assignments', { count: active.assignments.length })}</legend>
              {active.assignments.length === 0 ? (
                <p style={styles.subtle}>{t('marketplace.notAssigned')}</p>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                  {active.assignments.map((a) => (
                    <li key={a.id} style={styles.assignRow}>
                      <code>{a.scopeKind}</code>{a.scopeValue ? <code>:{a.scopeValue}</code> : null} pinned v{a.pinnedVersion}
                      {a.pinnedVersion < active.publishedVersion && <span style={styles.upgrade}> upgrade →</span>}
                    </li>
                  ))}
                </ul>
              )}
              <div style={styles.assignRow}>
                <select value={scopeKind} onChange={(e) => setScopeKind(e.target.value as typeof scopeKind)} style={styles.select}>
                  <option value="office">office</option>
                  <option value="role">role</option>
                  <option value="portal">portal</option>
                  <option value="global">global</option>
                </select>
                <input
                  style={styles.input}
                  placeholder={scopeKind === 'global' ? '(no value)' : 'scope value'}
                  value={scopeValue}
                  disabled={scopeKind === 'global'}
                  onChange={(e) => setScopeValue(e.target.value)}
                />
                <button type="button" onClick={assign} disabled={busy === 'assign'} style={styles.secondary}>
                  {busy === 'assign' ? '…' : t('marketplace.assign')}
                </button>
              </div>
            </fieldset>

            <div style={styles.actions}>
              <button type="button" onClick={exportListing} style={styles.secondary}>{t('marketplace.exportFile')}</button>
            </div>
          </>
        )}
      </section>

      {notice && <div style={styles.notice}>{notice}</div>}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  layout: { display: 'grid', gridTemplateColumns: '340px 1fr', gap: 24, position: 'relative' },
  left: { borderRight: '1px solid var(--color-border)', paddingRight: 16, display: 'flex', flexDirection: 'column', gap: 8 },
  right: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 },
  h2: { margin: 0, fontSize: 13, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-muted)' },
  h2title: { margin: 0, fontSize: 20, fontWeight: 600 },
  input: { fontSize: 13, padding: '6px 8px', border: '1px solid var(--color-border)', borderRadius: 4, background: 'var(--color-bg)' },
  select: { fontSize: 13, padding: '6px 8px', border: '1px solid var(--color-border)', borderRadius: 4, background: 'var(--color-bg)' },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  secondary: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, cursor: 'pointer' },
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 4 },
  cardBtn: { width: '100%', textAlign: 'left', background: 'transparent', border: '1px solid transparent', borderRadius: 'var(--radius)', padding: '8px 10px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 2 },
  cardActive: { background: 'var(--color-bg-2)', border: '1px solid var(--color-border)' },
  meta: { fontSize: 11, color: 'var(--color-muted)' },
  tags: { fontSize: 11, color: 'var(--color-muted)' },
  fieldset: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 12 },
  legend: { padding: '0 6px', fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: 0.5 },
  subtle: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  assignRow: { display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' },
  upgrade: { color: 'var(--color-warning, #d68800)', fontSize: 12, fontWeight: 600 },
  actions: { display: 'flex', gap: 8 },
  notice: { position: 'fixed', bottom: 24, right: 24, background: 'var(--color-bg-2)', border: '1px solid var(--color-border)', padding: '8px 12px', borderRadius: 'var(--radius)', fontSize: 13, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' },
};
