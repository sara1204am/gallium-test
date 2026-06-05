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

interface DraftRow {
  id: string;
  name: string;
  description: string | null;
  status: 'pending' | 'applied' | 'reverted' | 'failed';
  migrationName: string | null;
  appliedAt: string | null;
  revertedAt: string | null;
  createdAt: string;
  error: string | null;
}

interface DraftDetail extends DraftRow {
  nlPrompt: string;
  diffJson: { ops: unknown[]; rationale?: string };
}

interface ApplyResponse {
  dryRun: boolean;
  migrationPath?: string;
  migrationSql?: string;
  schemaAppend?: string;
  migrationName?: string;
  note?: string;
}

export function SchemaStudioClient() {
  const t = useTranslations('adminPages');
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [active, setActive] = useState<DraftDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<ApplyResponse | null>(null);

  // New-draft form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [nlPrompt, setNlPrompt] = useState('');

  const reload = useCallback(async () => {
    const res = await fetch('/api/admin/schema-studio', { credentials: 'include' });
    if (!res.ok) {
      setNotice(`Failed to load: ${res.status}`);
      return;
    }
    const body = (await res.json()) as { drafts: DraftRow[] };
    setDrafts(body.drafts);
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const openDraft = async (id: string) => {
    setActive(null);
    setPreview(null);
    const res = await fetch(`/api/admin/schema-studio/${id}`, { credentials: 'include' });
    if (!res.ok) { setNotice('Failed to load draft'); return; }
    setActive((await res.json()) as DraftDetail);
  };

  const createNew = async () => {
    if (!name.trim() || !nlPrompt.trim()) { setNotice('Name and prompt are required'); return; }
    setBusy('creating');
    try {
      const res = await fetch('/api/admin/schema-studio', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ name, description: description || undefined, nlPrompt }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error?.code ?? `http_${res.status}`);
      }
      const newDraft = (await res.json()) as DraftRow & { destructive: boolean };
      setName(''); setDescription(''); setNlPrompt('');
      await reload();
      await openDraft(newDraft.id);
      setNotice(newDraft.destructive ? 'Draft created — contains destructive ops.' : 'Draft created.');
    } catch (e) {
      setNotice(`Create failed: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const apply = async (dryRun: boolean, destructiveOk: boolean) => {
    if (!active) return;
    setBusy(dryRun ? 'preview' : 'apply');
    try {
      const res = await fetch(`/api/admin/schema-studio/${active.id}/apply`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
        body: JSON.stringify({ dryRun, destructiveOk }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error?.code ?? `http_${res.status}`);
      }
      const body = (await res.json()) as ApplyResponse;
      setPreview(body);
      if (!dryRun) {
        setNotice(`Applied. ${body.note ?? ''}`);
        await reload();
        await openDraft(active.id);
      }
    } catch (e) {
      setNotice(`${dryRun ? 'Preview' : 'Apply'} failed: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const undo = async () => {
    if (!active) return;
    if (!confirm(t('schemaStudio.confirmUndo'))) return;
    setBusy('undo');
    try {
      const res = await fetch(`/api/admin/schema-studio/${active.id}/undo`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'x-csrf-token': getCsrf() },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error?.code ?? `http_${res.status}`);
      }
      const body = await res.json();
      setNotice(t('schemaStudio.undone'));
      setPreview({ dryRun: true, migrationSql: body.rollbackSql });
      await reload();
      await openDraft(active.id);
    } catch (e) {
      setNotice(`Undo failed: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const ops = (active?.diffJson?.ops ?? []) as Array<{ kind: string; [k: string]: unknown }>;
  const destructive = ops.some((o) => o.kind === 'dropModel' || o.kind === 'dropField' || o.kind === 'dropIndex');

  return (
    <div style={styles.layout}>
      <aside style={styles.left}>
        <h2 style={styles.h2}>{t('schemaStudio.newDraft')}</h2>
        <input style={styles.input} placeholder={t('schemaStudio.shortName')} value={name} onChange={(e) => setName(e.target.value)} />
        <input style={styles.input} placeholder={t('schemaStudio.descriptionOptional')} value={description} onChange={(e) => setDescription(e.target.value)} />
        <textarea
          style={styles.textarea}
          placeholder={t('schemaStudio.nlPromptPlaceholder')}
          value={nlPrompt}
          onChange={(e) => setNlPrompt(e.target.value)}
        />
        <button type="button" onClick={createNew} disabled={busy === 'creating'} style={styles.primary}>
          {busy === 'creating' ? t('schemaStudio.askingAi') : t('schemaStudio.proposeDiff')}
        </button>

        <h2 style={{ ...styles.h2, marginTop: 24 }}>{t('schemaStudio.drafts')}</h2>
        <ul style={styles.list}>
          {drafts.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => openDraft(d.id)}
                style={{ ...styles.draftBtn, ...(active?.id === d.id ? styles.draftBtnActive : {}) }}
              >
                <strong>{d.name}</strong>
                <span style={styles.draftMeta}>{d.status} · {new Date(d.createdAt).toLocaleString()}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section style={styles.right}>
        {!active ? (
          <p style={{ color: 'var(--color-muted)' }}>{t('schemaStudio.selectOrCreate')}</p>
        ) : (
          <>
            <header>
              <h2 style={styles.h2}>{active.name}</h2>
              <p style={styles.subtle}>status: <strong>{active.status}</strong>{active.migrationName ? ` · ${active.migrationName}` : ''}</p>
            </header>

            <fieldset style={styles.fieldset}>
              <legend style={styles.legend}>{t('schemaStudio.nlPrompt')}</legend>
              <pre style={styles.pre}>{active.nlPrompt}</pre>
            </fieldset>

            <fieldset style={styles.fieldset}>
              <legend style={styles.legend}>{t('schemaStudio.proposedDiff', { count: ops.length, destructive: destructive ? ' · DESTRUCTIVE' : '' })}</legend>
              <pre style={styles.pre}>{JSON.stringify(active.diffJson, null, 2)}</pre>
            </fieldset>

            {active.error && (
              <fieldset style={{ ...styles.fieldset, borderColor: 'var(--color-danger)' }}>
                <legend style={styles.legend}>{t('schemaStudio.errorLegend')}</legend>
                <pre style={styles.pre}>{active.error}</pre>
              </fieldset>
            )}

            <div style={styles.actionsRow}>
              <button type="button" disabled={!!busy} onClick={() => apply(true, destructive)} style={styles.secondary}>
                {busy === 'preview' ? t('schemaStudio.loading') : t('schemaStudio.previewFiles')}
              </button>
              {active.status === 'pending' && (
                <button type="button" disabled={!!busy} onClick={() => apply(false, destructive)} style={styles.primary}>
                  {busy === 'apply' ? t('schemaStudio.applying') : destructive ? t('schemaStudio.applyDestructive') : t('schemaStudio.apply')}
                </button>
              )}
              {active.status === 'applied' && (
                <button type="button" disabled={!!busy} onClick={undo} style={styles.warn}>
                  {busy === 'undo' ? t('schemaStudio.undoing') : t('schemaStudio.undo')}
                </button>
              )}
            </div>

            {preview && (
              <fieldset style={styles.fieldset}>
                <legend style={styles.legend}>{t('schemaStudio.preview')} {preview.migrationName ? `· ${preview.migrationName}` : ''}</legend>
                {preview.schemaAppend && preview.schemaAppend.trim() && (
                  <>
                    <p style={styles.subtle}>{t('schemaStudio.schemaAppend')}</p>
                    <pre style={styles.pre}>{preview.schemaAppend}</pre>
                  </>
                )}
                <p style={styles.subtle}>{t('schemaStudio.migrationSql')}</p>
                <pre style={styles.pre}>{preview.migrationSql}</pre>
                {preview.note && <p style={styles.note}>{preview.note}</p>}
              </fieldset>
            )}
          </>
        )}
      </section>

      {notice && <div style={styles.notice}>{notice}</div>}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  layout: { display: 'grid', gridTemplateColumns: '320px 1fr', gap: 24, position: 'relative' },
  left: { borderRight: '1px solid var(--color-border)', paddingRight: 16, display: 'flex', flexDirection: 'column', gap: 8 },
  right: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 },
  h2: { margin: 0, fontSize: 14, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-muted)' },
  input: { fontSize: 13, padding: '6px 8px', border: '1px solid var(--color-border)', borderRadius: 4, background: 'var(--color-bg)' },
  textarea: { fontSize: 13, padding: '6px 8px', minHeight: 80, border: '1px solid var(--color-border)', borderRadius: 4, background: 'var(--color-bg)', fontFamily: 'inherit' },
  primary: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  secondary: { background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, cursor: 'pointer' },
  warn: { background: 'var(--color-danger, #c0392b)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, cursor: 'pointer' },
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 4 },
  draftBtn: { width: '100%', textAlign: 'left', background: 'transparent', border: '1px solid transparent', borderRadius: 'var(--radius)', padding: '6px 10px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 2 },
  draftBtnActive: { background: 'var(--color-bg-2)', border: '1px solid var(--color-border)' },
  draftMeta: { fontSize: 11, color: 'var(--color-muted)' },
  fieldset: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 12 },
  legend: { padding: '0 6px', fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: 0.5 },
  pre: { margin: 0, fontFamily: 'monospace', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
  subtle: { margin: 0, fontSize: 12, color: 'var(--color-muted)' },
  note: { margin: '8px 0 0', fontSize: 12, color: 'var(--color-muted)', fontStyle: 'italic' },
  actionsRow: { display: 'flex', gap: 8 },
  notice: { position: 'fixed', bottom: 24, right: 24, background: 'var(--color-bg-2)', border: '1px solid var(--color-border)', padding: '8px 12px', borderRadius: 'var(--radius)', fontSize: 13, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' },
};
