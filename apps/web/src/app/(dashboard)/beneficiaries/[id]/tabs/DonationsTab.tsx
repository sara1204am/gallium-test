'use client';

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';
import { InputTextarea } from 'primereact/inputtextarea';
import { useToast } from '@/context/ToastContext';
import { createDonation, deleteDonation, listDonations, type DonationRow } from '@/lib/api/donations';
import { listDonationItems, type OrgRow } from '@/lib/api/organization';

// ── Types ──────────────────────────────────────────────────────────────────────

interface DonationItemOption {
  label: string;
  value: string;
  icon: string | null;
  color: string | null;
}

// ── Component ──────────────────────────────────────────────────────────────────

export function DonationsTab({ beneficiaryId, canWrite }: { beneficiaryId: string; canWrite: boolean }) {
  const t = useTranslations('donations.tab');
  const toast = useToast();

  // ── Donation list state ──────────────────────────────────────────────────────
  const [rows, setRows] = useState<DonationRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // ── Form state ───────────────────────────────────────────────────────────────
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [qty, setQty] = useState<number | null>(1);
  const [notes, setNotes] = useState('');

  // ── Donation items catalog ───────────────────────────────────────────────────
  const [donationItems, setDonationItems] = useState<OrgRow[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);

  useEffect(() => {
    setItemsLoading(true);
    listDonationItems({ limit: 200 })
      .then((result) => {
        setDonationItems(result.rows.filter((r) => r.status));
      })
      .catch(() => {
        /* silently ignore — picker will be empty */
      })
      .finally(() => setItemsLoading(false));
  }, []);

  const itemOptions: DonationItemOption[] = useMemo(
    () =>
      donationItems.map((it) => ({
        value: it.id,
        label: it.name,
        icon: it.icon,
        color: it.color,
      })),
    [donationItems],
  );

  // ── Reload donations ─────────────────────────────────────────────────────────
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

  // ── Run a mutation ───────────────────────────────────────────────────────────
  const run = async (
    fn: () => Promise<unknown>,
    messages?: { success: string; failure: string },
  ) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await reload();
      if (messages) toast.success(messages.success);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      toast.error(messages ? messages.failure : message);
    } finally {
      setBusy(false);
    }
  };

  // ── Submit form ──────────────────────────────────────────────────────────────
  const handleRecord = () => {
    if (!selectedItemId || !qty || qty <= 0) return;
    void run(async () => {
      await createDonation(beneficiaryId, {
        notes: notes.trim() || undefined,
        lines: [{ donationItemId: selectedItemId, quantity: qty }],
      });
      setSelectedItemId(null);
      setQty(1);
      setNotes('');
    }, { success: t('recorded'), failure: t('recordFailed') });
  };

  // ── a11y ids ─────────────────────────────────────────────────────────────────
  const itemFieldId = useId();
  const qtyFieldId = useId();
  const notesFieldId = useId();

  // ── Item option template ──────────────────────────────────────────────────────
  const itemOptionTemplate = (option: DonationItemOption) => (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      {option.icon && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 22,
            height: 22,
            borderRadius: 4,
            background: option.color ?? 'var(--color-primary-soft, #eff6ff)',
            fontSize: 13,
          }}
        >
          {option.icon}
        </span>
      )}
      <span>{option.label}</span>
    </span>
  );

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <div>
      <h3 style={S.sectionTitle}>{t('title')}</h3>

      {error && <p style={S.error}>{error}</p>}

      {canWrite && (
        <div style={S.form}>
          {/* Donation item picker */}
          <div style={S.field}>
            <label htmlFor={itemFieldId} style={S.label}>
              {t('itemLabel')}<span style={S.required}> *</span>
            </label>
            <Dropdown
              inputId={itemFieldId}
              value={selectedItemId}
              options={itemOptions}
              onChange={(e) => setSelectedItemId(e.value as string | null)}
              placeholder={itemsLoading ? '…' : t('itemPlaceholder')}
              itemTemplate={itemOptionTemplate}
              valueTemplate={(option: DonationItemOption | null) =>
                option ? itemOptionTemplate(option) : <span style={{ color: 'var(--color-muted)' }}>{itemsLoading ? '…' : t('itemPlaceholder')}</span>
              }
              filter
              filterPlaceholder={t('itemFilterPlaceholder')}
              showClear
              disabled={busy || itemsLoading}
              style={{ width: '100%' }}
            />
          </div>

          {/* Quantity */}
          <div style={S.field}>
            <label htmlFor={qtyFieldId} style={S.label}>
              {t('qtyLabel')}
            </label>
            <InputNumber
              inputId={qtyFieldId}
              value={qty}
              onValueChange={(e) => setQty(e.value ?? null)}
              min={0.5}
              step={0.5}
              minFractionDigits={0}
              maxFractionDigits={2}
              useGrouping={false}
              disabled={busy}
              style={{ width: '100%' }}
            />
          </div>

          {/* Notes */}
          <div style={S.field}>
            <label htmlFor={notesFieldId} style={S.label}>
              {t('notesLabel')}
            </label>
            <InputTextarea
              id={notesFieldId}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('notesPlaceholder')}
              rows={2}
              disabled={busy}
              style={{ width: '100%' }}
              autoResize
            />
          </div>

          <div style={S.formFooter}>
            <Button
              type="button"
              label={t('record')}
              icon="pi pi-plus"
              size="small"
              disabled={busy || !selectedItemId || !qty || qty <= 0}
              loading={busy}
              onClick={handleRecord}
            />
          </div>
        </div>
      )}

      {/* Donations list */}
      {rows.length === 0 ? (
        <p style={S.empty}>{t('empty')}</p>
      ) : (
        <ul style={S.list}>
          {rows.map((d) => (
            <li key={d.id} style={S.listItem}>
              <div style={S.listItemHeader}>
                <span style={S.listItemDate}>
                  <i className="pi pi-calendar" style={{ marginRight: 5, fontSize: 11 }} />
                  {new Date(d.donatedAt).toLocaleDateString()}
                </span>
                {canWrite && (
                  <Button
                    type="button"
                    icon="pi pi-trash"
                    severity="danger"
                    text
                    size="small"
                    disabled={busy}
                    onClick={() => run(() => deleteDonation(beneficiaryId, d.id), { success: t('deleted'), failure: t('deleteFailed') })}
                    aria-label={t('delete')}
                    tooltip={t('delete')}
                    tooltipOptions={{ position: 'top' }}
                  />
                )}
              </div>

              <ul style={S.linesList}>
                {d.lines.map((l) => (
                  <li key={l.id} style={S.lineItem}>
                    <span style={S.lineName}>{l.item?.name ?? l.donationItemId}</span>
                    <span style={S.lineQty}>× {l.quantity}</span>
                  </li>
                ))}
              </ul>

              {d.notes && <p style={S.donationNotes}>{d.notes}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  sectionTitle: { fontSize: 15, fontWeight: 600, margin: '0 0 12px' },
  error: { margin: '0 0 10px', fontSize: 13, color: 'var(--color-danger, #dc2626)' },

  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    padding: '14px 16px',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    background: 'var(--color-surface-raised, #f8fafc)',
    marginBottom: 16,
  },
  field: { display: 'flex', flexDirection: 'column', gap: 5 },
  label: { fontSize: 12, fontWeight: 600, color: 'var(--color-fg-2, #334155)' },
  required: { color: 'var(--color-danger, #dc2626)' },
  formFooter: { display: 'flex', justifyContent: 'flex-end' },

  empty: { fontSize: 13, color: 'var(--color-muted)', margin: 0 },

  list: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  listItem: {
    padding: '10px 12px',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    fontSize: 13,
  },
  listItemHeader: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 },
  listItemDate: { flex: 1, fontWeight: 600, color: 'var(--color-fg-2, #334155)', fontSize: 13 },

  linesList: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 3 },
  lineItem: { display: 'flex', alignItems: 'center', gap: 6 },
  lineName: { color: 'var(--color-fg, #0f172a)', fontWeight: 500 },
  lineQty: { color: 'var(--color-muted)', fontSize: 12 },

  donationNotes: { margin: '6px 0 0', fontSize: 12, fontStyle: 'italic', color: 'var(--color-muted)' },
};
