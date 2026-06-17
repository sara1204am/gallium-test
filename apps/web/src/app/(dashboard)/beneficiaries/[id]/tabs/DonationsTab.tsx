'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createDonation, deleteDonation, listDonations, type DonationRow } from '@/lib/api/donations';

const input: React.CSSProperties = { padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 };
const btn: React.CSSProperties = { ...input, cursor: 'pointer' };

export function DonationsTab({ beneficiaryId, canWrite }: { beneficiaryId: string; canWrite: boolean }) {
  const t = useTranslations('donations.tab');
  const [rows, setRows] = useState<DonationRow[]>([]);
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('1');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRows(await listDonations(beneficiaryId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [beneficiaryId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (fn: () => Promise<unknown>) => {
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

  return (
    <div>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 8px' }}>{t('title')}</h3>
      {error && <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p>}

      {canWrite && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <input value={itemId} onChange={(e) => setItemId(e.target.value)} placeholder={t('itemIdPlaceholder')} style={{ ...input, flex: 1, minWidth: 150 }} />
          <input value={qty} onChange={(e) => setQty(e.target.value)} type="number" min="0" step="0.5" style={{ ...input, width: 80 }} />
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('notesPlaceholder')} style={{ ...input, flex: 1, minWidth: 150 }} />
          <button
            type="button"
            disabled={busy || !itemId.trim()}
            onClick={() => run(async () => {
              await createDonation(beneficiaryId, { notes: notes || undefined, lines: [{ donationItemId: itemId.trim(), quantity: Number(qty) || 1 }] });
              setItemId(''); setQty('1'); setNotes('');
            })}
            style={{ ...btn, background: 'var(--color-primary)', color: 'var(--color-primary-fg,#fff)', border: 'none' }}
          >
            {t('record')}
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((d) => (
            <li key={d.id} style={{ padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ flex: 1, fontWeight: 500 }}>{new Date(d.donatedAt).toLocaleDateString()}</span>
                {canWrite && (
                  <button type="button" disabled={busy} onClick={() => run(() => deleteDonation(beneficiaryId, d.id))} style={{ ...btn, color: '#b91c1c' }}>
                    {t('delete')}
                  </button>
                )}
              </div>
              <ul style={{ margin: '4px 0 0', paddingLeft: 16, color: 'var(--color-muted)' }}>
                {d.lines.map((l) => (
                  <li key={l.id}>{l.item?.name ?? l.donationItemId} × {l.quantity}</li>
                ))}
              </ul>
              {d.notes && <p style={{ margin: '4px 0 0', fontStyle: 'italic' }}>{d.notes}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
