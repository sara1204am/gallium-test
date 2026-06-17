'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

interface Party {
  id: string;
  firstName: string | null;
  lastName: string | null;
}
interface Message {
  id: string;
  subject: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  favorite: boolean;
  archived: boolean;
  from: Party;
  to: Party;
}
type Box = 'inbox' | 'sent' | 'archived';

function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}
async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}
const name = (p: Party) => [p.firstName, p.lastName].filter(Boolean).join(' ') || p.id.slice(0, 8);
const input: React.CSSProperties = { padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 };

export function InboxClient() {
  const t = useTranslations('inbox');
  const [box, setBox] = useState<Box>('inbox');
  const [rows, setRows] = useState<Message[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [compose, setCompose] = useState({ toUserId: '', subject: '', body: '' });
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const { rows } = await call<{ rows: Message[] }>('GET', `/api/inbox?box=${box}`);
      setRows(rows);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [box]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const boxes: Box[] = ['inbox', 'sent', 'archived'];

  return (
    <div>
      {error && <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p>}

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {boxes.map((bxn) => (
          <button
            key={bxn}
            type="button"
            onClick={() => setBox(bxn)}
            style={{ ...input, cursor: 'pointer', fontWeight: box === bxn ? 700 : 400, background: box === bxn ? 'var(--color-primary)' : 'transparent', color: box === bxn ? 'var(--color-primary-fg,#fff)' : 'inherit', border: box === bxn ? 'none' : input.border }}
          >
            {t(`box.${bxn}`)}
          </button>
        ))}
      </div>

      {/* Compose */}
      <details style={{ marginBottom: 16 }}>
        <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>{t('compose')}</summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8, maxWidth: 480 }}>
          <input value={compose.toUserId} onChange={(e) => setCompose({ ...compose, toUserId: e.target.value })} placeholder={t('toPlaceholder')} style={input} />
          <input value={compose.subject} onChange={(e) => setCompose({ ...compose, subject: e.target.value })} placeholder={t('subjectPlaceholder')} style={input} />
          <textarea value={compose.body} onChange={(e) => setCompose({ ...compose, body: e.target.value })} placeholder={t('bodyPlaceholder')} rows={3} style={input} />
          <button
            type="button"
            disabled={busy || !compose.toUserId.trim() || !compose.subject.trim() || !compose.body.trim()}
            onClick={() => act(async () => { await call('POST', '/api/inbox', compose); setCompose({ toUserId: '', subject: '', body: '' }); })}
            style={{ ...input, cursor: 'pointer', background: 'var(--color-primary)', color: 'var(--color-primary-fg,#fff)', border: 'none' }}
          >
            {t('send')}
          </button>
        </div>
      </details>

      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((m) => (
            <li key={m.id} style={{ padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13, fontWeight: !m.readAt && box === 'inbox' ? 600 : 400 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ flex: 1 }}>{m.subject}</span>
                <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
                  {box === 'sent' ? `→ ${name(m.to)}` : name(m.from)}
                </span>
              </div>
              <p style={{ margin: '4px 0 0', color: 'var(--color-muted)' }}>{m.body}</p>
              {box !== 'sent' && (
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  {!m.readAt && (
                    <button type="button" disabled={busy} onClick={() => act(() => call('PATCH', `/api/inbox/${m.id}`, { read: true }))} style={{ ...input, padding: '2px 8px', cursor: 'pointer' }}>{t('markRead')}</button>
                  )}
                  <button type="button" disabled={busy} onClick={() => act(() => call('PATCH', `/api/inbox/${m.id}`, { archived: !m.archived }))} style={{ ...input, padding: '2px 8px', cursor: 'pointer' }}>{m.archived ? t('unarchive') : t('archive')}</button>
                  <button type="button" disabled={busy} onClick={() => act(() => call('PATCH', `/api/inbox/${m.id}`, { favorite: !m.favorite }))} style={{ ...input, padding: '2px 8px', cursor: 'pointer' }}>{m.favorite ? '★' : '☆'}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
