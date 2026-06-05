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

interface StandaloneRow {
  id: string;
  name: string;
  description: string | null;
  activationKind: string;
  portalVisible: boolean;
  anonymousAllowed: boolean;
  alertTargetRole: string | null;
  status: string;
  formDefinition: { id: string; slug: string; version: number };
}

interface StandaloneDetail extends StandaloneRow {
  formDefinition: StandaloneRow['formDefinition'] & { name: string; fields: unknown };
  placements: { id: string; kind: string; target: string; configJson: unknown }[];
  accessTokens: { id: string; recipient: string | null; expiresAt: string; consumedAt: string | null; createdAt: string }[];
}

interface PublishableForm {
  id: string;
  slug: string;
  name: string;
  version: number;
}

const PLACEMENT_KINDS = ['inline', 'modal-button', 'sidebar-panel', 'widget', 'dedicated-page'] as const;

export function StandaloneFormsClient() {
  const t = useTranslations('adminPages');
  const tInt = useTranslations('integrations.standaloneForms');
  const [items, setItems] = useState<StandaloneRow[]>([]);
  const [forms, setForms] = useState<PublishableForm[]>([]);
  const [active, setActive] = useState<StandaloneDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create form state — bind an existing published form.
  const [formDefinitionId, setFormDefinitionId] = useState('');
  const [name, setName] = useState('');
  const [anonymousAllowed, setAnonymousAllowed] = useState(true);
  const [portalVisible, setPortalVisible] = useState(false);

  // AI: create a brand-new form from a natural-language description.
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiDescription, setAiDescription] = useState('');

  // Add placement state
  const [placementKind, setPlacementKind] = useState<typeof PLACEMENT_KINDS[number]>('dedicated-page');
  const [placementTarget, setPlacementTarget] = useState('');

  // Token state
  const [tokenRecipient, setTokenRecipient] = useState('');
  const [lastToken, setLastToken] = useState<{ url: string; expiresAt: string } | null>(null);

  const reload = useCallback(async () => {
    const res = await fetch('/api/admin/standalone-forms', { credentials: 'include' });
    if (!res.ok) { setNotice(`Load failed: ${res.status}`); return; }
    const body = (await res.json()) as { standalones: StandaloneRow[]; forms: PublishableForm[] };
    setItems(body.standalones);
    setForms(body.forms);
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  // Resolve the AI capability flag once — gates the "create from description" UI.
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/ai/capabilities', { credentials: 'include' });
        if (!res.ok) return;
        const body = (await res.json()) as {
          capabilities?: Record<string, { enabled?: boolean }>;
        };
        setAiEnabled(body.capabilities?.['ai.form-builder-nl']?.enabled ?? false);
      } catch {
        /* capability stays off on error */
      }
    })();
  }, []);

  const createFromDescription = async () => {
    if (!aiDescription.trim()) { setNotice(tInt('describeFirst')); return; }
    setBusy('ai-create');
    try {
      const res = await fetch('/api/admin/standalone-forms/from-description', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ description: aiDescription.trim(), anonymousAllowed, portalVisible }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.code ?? `http_${res.status}`);
      setAiDescription('');
      await reload();
      await open(body.standalone.id);
      setNotice(t('standaloneForms.notices.formCreated'));
    } catch (e) {
      setNotice(t('standaloneForms.notices.createFailed', { msg: (e as Error).message }));
    } finally { setBusy(null); }
  };

  const open = async (id: string) => {
    const res = await fetch(`/api/admin/standalone-forms/${id}`, { credentials: 'include' });
    if (!res.ok) { setNotice(`Load detail failed: ${res.status}`); return; }
    setActive((await res.json()) as StandaloneDetail);
    setLastToken(null);
  };

  const create = async () => {
    if (!formDefinitionId) { setNotice(tInt('pickFormFirst')); return; }
    setBusy('create');
    try {
      const res = await fetch('/api/admin/standalone-forms', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ formDefinitionId, name: name || undefined, anonymousAllowed, portalVisible }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.code ?? `http_${res.status}`);
      setFormDefinitionId('');
      setName('');
      await reload();
      await open(body.standalone.id);
      setNotice(t('standaloneForms.notices.formCreated'));
    } catch (e) {
      setNotice(t('standaloneForms.notices.createFailed', { msg: (e as Error).message }));
    } finally { setBusy(null); }
  };

  const addPlacement = async () => {
    if (!active) return;
    if (!placementTarget.trim()) { setNotice(tInt('targetRequired')); return; }
    setBusy('placement');
    try {
      const res = await fetch(`/api/admin/standalone-forms/${active.id}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ kind: placementKind, target: placementTarget }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.code ?? `http_${res.status}`);
      setPlacementTarget('');
      await open(active.id);
      setNotice(t('standaloneForms.notices.placementAdded'));
    } catch (e) {
      setNotice(t('standaloneForms.notices.placementFailed', { msg: (e as Error).message }));
    } finally { setBusy(null); }
  };

  const issueToken = async () => {
    if (!active) return;
    setBusy('token');
    try {
      const res = await fetch(`/api/admin/standalone-forms/${active.id}/token`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ recipient: tokenRecipient || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.code ?? `http_${res.status}`);
      setLastToken({ url: body.url, expiresAt: body.expiresAt });
      setTokenRecipient('');
      await open(active.id);
      setNotice(t('standaloneForms.notices.tokenIssued'));
    } catch (e) {
      setNotice(t('standaloneForms.notices.tokenFailed', { msg: (e as Error).message }));
    } finally { setBusy(null); }
  };

  return (
    <div style={styles.layout}>
      <aside style={styles.left}>
        <h2 style={styles.h2}>{tInt('newFromExisting')}</h2>
        <select
          style={styles.select}
          value={formDefinitionId}
          onChange={(e) => setFormDefinitionId(e.target.value)}
        >
          <option value="">{tInt('selectForm')}</option>
          {forms.map((f) => (
            <option key={f.id} value={f.id}>{f.name} · {f.slug} · v{f.version}</option>
          ))}
        </select>
        <input
          style={styles.input2}
          placeholder={tInt('namePlaceholder')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <label style={styles.inline}>
          <input type="checkbox" checked={anonymousAllowed} onChange={(e) => setAnonymousAllowed(e.target.checked)} />
          {t('standaloneForms.allowAnonymous')}
        </label>
        <label style={styles.inline}>
          <input type="checkbox" checked={portalVisible} onChange={(e) => setPortalVisible(e.target.checked)} />
          {t('standaloneForms.visibleInPortal')}
        </label>
        <button type="button" onClick={create} disabled={busy === 'create'} style={styles.primary}>
          {busy === 'create' ? tInt('creating') : tInt('createStandalone')}
        </button>

        {aiEnabled && (
          <>
            <h2 style={{ ...styles.h2, marginTop: 20 }}>{tInt('newFromDescription')}</h2>
            <textarea
              style={styles.textarea}
              rows={4}
              placeholder={tInt('describePlaceholder')}
              value={aiDescription}
              onChange={(e) => setAiDescription(e.target.value)}
            />
            <button
              type="button"
              onClick={createFromDescription}
              disabled={busy === 'ai-create'}
              style={styles.primary}
            >
              {busy === 'ai-create' ? tInt('generating') : tInt('generateWithAi')}
            </button>
          </>
        )}

        <h2 style={{ ...styles.h2, marginTop: 24 }}>{t('standaloneForms.formsCount', { count: items.length })}</h2>
        <ul style={styles.list}>
          {items.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => open(s.id)} style={{ ...styles.card, ...(active?.id === s.id ? styles.cardActive : {}) }}>
                <strong>{s.name}</strong>
                <span style={styles.meta}>{s.formDefinition.slug} · v{s.formDefinition.version}</span>
                <span style={styles.meta}>
                  {s.anonymousAllowed ? 'anon' : 'auth'}{s.portalVisible ? ' · portal' : ''}{s.alertTargetRole ? ` · → ${s.alertTargetRole}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section style={styles.right}>
        {!active ? (
          <p style={{ color: 'var(--color-muted)' }}>{t('standaloneForms.selectOrCreate')}</p>
        ) : (
          <>
            <header>
              <h2 style={styles.h2title}>{active.name}</h2>
              <p style={styles.subtle}>
                {active.formDefinition.slug} · v{active.formDefinition.version} · {active.status}
                {active.alertTargetRole && ` · alerts → ${active.alertTargetRole}`}
              </p>
            </header>
            {active.description && <p>{active.description}</p>}

            <fieldset style={styles.fieldset}>
              <legend style={styles.legend}>{t('standaloneForms.placementsCount', { count: active.placements.length })}</legend>
              {active.placements.length === 0 ? (
                <p style={styles.subtle}>{t('standaloneForms.noPlacements')}</p>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                  {active.placements.map((p) => (
                    <li key={p.id} style={styles.row}>
                      <code>{p.kind}</code> → <code>{p.target}</code>
                    </li>
                  ))}
                </ul>
              )}
              <div style={styles.row}>
                <select value={placementKind} onChange={(e) => setPlacementKind(e.target.value as typeof placementKind)} style={styles.select}>
                  {PLACEMENT_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
                <input style={styles.input} placeholder={tInt('targetPlaceholder')} value={placementTarget} onChange={(e) => setPlacementTarget(e.target.value)} />
                <button type="button" onClick={addPlacement} disabled={busy === 'placement'} style={styles.secondary}>{t('standaloneForms.add')}</button>
              </div>
            </fieldset>

            <fieldset style={styles.fieldset}>
              <legend style={styles.legend}>{t('standaloneForms.tokensCount', { count: active.accessTokens.length })}</legend>
              {active.accessTokens.length === 0 ? (
                <p style={styles.subtle}>{t('standaloneForms.noTokens')}</p>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                  {active.accessTokens.map((tok) => (
                    <li key={tok.id} style={styles.row}>
                      <span>{tok.recipient ?? t('standaloneForms.noRecipient')}</span>
                      <span style={styles.subtle}>
                        {tok.consumedAt ? t('standaloneForms.usedDate', { date: new Date(tok.consumedAt).toLocaleString() })
                          : new Date(tok.expiresAt).getTime() < Date.now() ? t('standaloneForms.expired')
                          : t('standaloneForms.expiresDate', { date: new Date(tok.expiresAt).toLocaleString() })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div style={styles.row}>
                <input style={styles.input} placeholder={t('standaloneForms.recipientPlaceholder')} value={tokenRecipient} onChange={(e) => setTokenRecipient(e.target.value)} />
                <button type="button" onClick={issueToken} disabled={busy === 'token'} style={styles.secondary}>{t('standaloneForms.issueToken')}</button>
              </div>
              {lastToken && (
                <p style={styles.tokenBox}>
                  {t('standaloneForms.singleUseUrl')}<br />
                  <code>{`${typeof window !== 'undefined' ? window.location.origin : ''}${lastToken.url}`}</code>
                </p>
              )}
            </fieldset>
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
  input2: { fontSize: 13, padding: '6px 8px', border: '1px solid var(--color-border)', borderRadius: 4, background: 'var(--color-bg)' },
  input: { fontSize: 13, padding: '6px 8px', border: '1px solid var(--color-border)', borderRadius: 4, background: 'var(--color-bg)', flex: 1 },
  select: { fontSize: 13, padding: '6px 8px', border: '1px solid var(--color-border)', borderRadius: 4, background: 'var(--color-bg)' },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  secondary: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 12px', fontSize: 13, cursor: 'pointer' },
  inline: { display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 },
  textarea: { fontSize: 13, padding: '6px 8px', border: '1px solid var(--color-border)', borderRadius: 4, background: 'var(--color-bg)', resize: 'vertical', fontFamily: 'inherit' },
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 4 },
  card: { width: '100%', textAlign: 'left', background: 'transparent', border: '1px solid transparent', borderRadius: 'var(--radius)', padding: '6px 10px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 2 },
  cardActive: { background: 'var(--color-bg-2)', border: '1px solid var(--color-border)' },
  meta: { fontSize: 11, color: 'var(--color-muted)' },
  fieldset: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 12 },
  legend: { padding: '0 6px', fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: 0.5 },
  subtle: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  row: { display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' },
  tokenBox: { background: 'var(--color-bg-2)', padding: 8, borderRadius: 4, fontSize: 12, wordBreak: 'break-all' },
  notice: { position: 'fixed', bottom: 24, right: 24, background: 'var(--color-bg-2)', border: '1px solid var(--color-border)', padding: '8px 12px', borderRadius: 'var(--radius)', fontSize: 13, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' },
};
