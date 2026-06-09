'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Toast } from 'primereact/toast';
import { ProgressBar } from 'primereact/progressbar';
import { Tag } from 'primereact/tag';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { AppDialog } from '@/components/ui/AppDialog';
import { InputText } from 'primereact/inputtext';
import {
  getDataQuality,
  listContacts,
  mergeContacts,
  detectDuplicates,
  type Contact,
  type DataQuality,
} from '@/lib/api/address-book';
import { fullWidthPage } from '@/components/full-width-page';

// ─── Stat card ────────────────────────────────────────────────────────────────

function StatCard({
  label, value, total, color, icon,
}: { label: string; value: number; total: number; color: string; icon: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div style={{
      border: '1px solid var(--color-border)', borderRadius: 10, padding: '16px 20px',
      display: 'flex', flexDirection: 'column', gap: 8, flex: '1 1 160px', minWidth: 140,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color }}>
        <i className={`pi ${icon}`} />
        <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
      </div>
      <div style={{ fontSize: 28, fontWeight: 700, color }}>{value}</div>
      <ProgressBar value={pct} showValue={false} style={{ height: 4 }} color={color} />
      <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{pct}% of contacts</span>
    </div>
  );
}

// ─── Duplicate pair row ───────────────────────────────────────────────────────

interface DupePair {
  id: string;
  a: Contact;
  b: Contact;
}

function DupePairRow({ pair, onMerged }: { pair: DupePair; onMerged: () => void }) {
  const tQ = useTranslations('dashboardPages');
  const toast = useRef<Toast>(null);
  const [merging, setMerging] = useState(false);
  const [keepId, setKeepId] = useState<string>(pair.a.id);

  async function doMerge() {
    const sourceId = keepId === pair.a.id ? pair.b.id : pair.a.id;
    setMerging(true);
    try {
      await mergeContacts(keepId, sourceId);
      toast.current?.show({ severity: 'success', summary: tQ('addressBook.quality.merged'), life: 2000 });
      onMerged();
    } catch {
      toast.current?.show({ severity: 'error', summary: tQ('addressBook.quality.mergeFailed'), life: 3000 });
    } finally {
      setMerging(false);
    }
  }

  const name = (c: Contact) => `${c.firstName} ${c.lastName}`;
  const sub = (c: Contact) => [c.email, c.phone, c.organization].filter(Boolean).join(' · ');

  return (
    <div style={{
      border: '1px solid var(--color-border)', borderRadius: 8, padding: '12px 16px',
      display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
    }}>
      <Toast ref={toast} />
      {/* A */}
      <div
        onClick={() => setKeepId(pair.a.id)}
        style={{
          flex: 1, minWidth: 180, padding: '8px 12px', borderRadius: 6, cursor: 'pointer',
          border: `2px solid ${keepId === pair.a.id ? 'var(--color-primary)' : 'var(--color-border)'}`,
          background: keepId === pair.a.id ? '#eff6ff' : undefined,
        }}
      >
        <div style={{ fontWeight: 600, fontSize: 13 }}>{name(pair.a)}</div>
        <div style={{ fontSize: 11, color: 'var(--color-muted)' }}>{sub(pair.a)}</div>
        {keepId === pair.a.id && <Tag value="Keep" severity="info" style={{ marginTop: 4, fontSize: 10 }} />}
      </div>

      <div style={{ color: 'var(--color-muted)', fontSize: 18 }}>⇄</div>

      {/* B */}
      <div
        onClick={() => setKeepId(pair.b.id)}
        style={{
          flex: 1, minWidth: 180, padding: '8px 12px', borderRadius: 6, cursor: 'pointer',
          border: `2px solid ${keepId === pair.b.id ? 'var(--color-primary)' : 'var(--color-border)'}`,
          background: keepId === pair.b.id ? '#eff6ff' : undefined,
        }}
      >
        <div style={{ fontWeight: 600, fontSize: 13 }}>{name(pair.b)}</div>
        <div style={{ fontSize: 11, color: 'var(--color-muted)' }}>{sub(pair.b)}</div>
        {keepId === pair.b.id && <Tag value="Keep" severity="info" style={{ marginTop: 4, fontSize: 10 }} />}
      </div>

      <Button
        label="Merge"
        icon="pi pi-code-branch"
        size="small"
        loading={merging}
        onClick={() => confirmDialog({
          message: tQ('addressBook.quality.mergeMessage'),
          header: tQ('addressBook.quality.mergeHeader'),
          icon: 'pi pi-exclamation-triangle',
          acceptLabel: tQ('addressBook.quality.mergeAccept'),
          rejectLabel: tQ('addressBook.quality.mergeReject'),
          accept: doMerge,
        })}
      />
      <Button
        label={tQ('addressBook.quality.dismiss')}
        severity="secondary"
        outlined
        size="small"
        onClick={onMerged}
      />
    </div>
  );
}

// ─── Business card scanner ────────────────────────────────────────────────────

interface ScannedCard {
  firstName?: string; lastName?: string; email?: string; phone?: string;
  organization?: string; jobCt?: string; address?: string; notes?: string;
}

function BusinessCardScanner({ onDone }: { onDone: () => void }) {
  const tQ = useTranslations('dashboardPages');
  const [step, setStep] = useState<'upload' | 'review' | 'done'>('upload');
  const [preview, setPreview] = useState<string | null>(null);
  const [scanned, setScanned] = useState<ScannedCard | null>(null);
  const [draft, setDraft] = useState<ScannedCard>({});
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useRef<Toast>(null);

  async function handleFile(file: File) {
    setError(null);
    setPreview(URL.createObjectURL(file));
    setScanning(true);
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await fetch('/api/address-book/scan-card', {
        method: 'POST', body: form, credentials: 'include',
      });
      if (!res.ok) throw new Error('Scan failed');
      const data: ScannedCard = await res.json();
      setScanned(data);
      setDraft(data);
      setStep('review');
    } catch {
      setError(tQ('addressBook.quality.scan.extractFailed'));
      setScanned({});
      setDraft({});
      setStep('review');
    } finally {
      setScanning(false);
    }
  }

  async function handleSave() {
    if (!draft.firstName || !draft.lastName) {
      setError(tQ('addressBook.quality.scan.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      await fetch('/api/address-book', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(draft),
      });
      toast.current?.show({ severity: 'success', summary: tQ('addressBook.quality.scan.created'), life: 2000 });
      setStep('done');
      setTimeout(onDone, 1500);
    } catch {
      setError(tQ('addressBook.quality.scan.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  const field = (k: keyof ScannedCard, label: string) => (
    <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <label style={{ fontSize: 12, fontWeight: 500 }}>{label}</label>
      <InputText
        value={(draft[k] as string) ?? ''}
        onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value || undefined }))}
        style={{ fontSize: 13 }}
        size="small"
      />
    </div>
  );

  if (step === 'done') {
    return (
      <div style={{ textAlign: 'center', padding: 24 }}>
        <i className="pi pi-check-circle" style={{ fontSize: 40, color: '#16a34a' }} />
        <p>{tQ('addressBook.quality.scan.createdSuccess')}</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Toast ref={toast} />
      {step === 'upload' && (
        <>
          <div
            onClick={() => inputRef.current?.click()}
            style={{
              border: '2px dashed var(--color-border)', borderRadius: 10, padding: 40,
              textAlign: 'center', cursor: 'pointer',
            }}
          >
            <i className="pi pi-camera" style={{ fontSize: 32, color: 'var(--color-muted)', display: 'block', marginBottom: 8 }} />
            <p style={{ margin: 0 }}>{tQ('addressBook.quality.scan.uploadPrompt')}</p>
            {scanning && <p style={{ color: 'var(--color-muted)', marginTop: 8 }}>{tQ('addressBook.quality.scan.scanning')}</p>}
          </div>
          <input
            ref={inputRef} type="file" accept="image/*" style={{ display: 'none' }}
            onChange={(e) => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }}
          />
        </>
      )}

      {step === 'review' && (
        <>
          {preview && (
            // biome-ignore lint/performance/noImgElement: local object URL
            <img src={preview} alt="Business card" style={{ maxHeight: 180, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--color-border)' }} />
          )}
          {scanned && Object.keys(scanned).length === 0 && (
            <p style={{ fontSize: 12, color: '#92400e', background: '#fef3c7', borderRadius: 6, padding: '8px 12px', margin: 0 }}>
              {tQ('addressBook.quality.scan.noData')}
            </p>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {field('firstName', 'First name *')}
            {field('lastName', 'Last name *')}
            {field('email', 'Email')}
            {field('phone', 'Phone')}
            {field('organization', 'Organization')}
            {field('jobCt', 'Job title')}
            {field('address', 'Address')}
            {field('notes', 'Notes')}
          </div>
          {error && <p style={{ color: '#dc2626', fontSize: 12, margin: 0 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button label={tQ('addressBook.quality.scan.back')} severity="secondary" outlined onClick={() => setStep('upload')} size="small" />
            <Button label={tQ('addressBook.quality.scan.saveContact')} icon="pi pi-save" onClick={handleSave} loading={saving} size="small" />
          </div>
        </>
      )}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function DataQualityPage() {
  const t = useTranslations('dashboardPages');
  const [quality, setQuality] = useState<DataQuality | null>(null);
  const [loadingQ, setLoadingQ] = useState(true);
  const [dupePairs, setDupePairs] = useState<DupePair[]>([]);
  const [loadingD, setLoadingD] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [dismissedPairs, setDismissedPairs] = useState<Set<string>>(new Set());
  const toast = useRef<Toast>(null);

  async function loadQuality() {
    setLoadingQ(true);
    try {
      const q = await getDataQuality();
      setQuality(q);
    } catch {
      toast.current?.show({ severity: 'error', summary: t('addressBook.quality.loadStatsFailed'), life: 3000 });
    } finally {
      setLoadingQ(false);
    }
  }

  async function loadDuplicates() {
    setLoadingD(true);
    try {
      // Sample up to 20 contacts and detect duplicates for each, de-duplicate pairs
      const { items } = await listContacts({ limit: 20 });
      const seen = new Set<string>();
      const pairs: DupePair[] = [];
      await Promise.all(
        items.map(async (contact) => {
          const dupes = await detectDuplicates(contact.id).catch(() => []);
          for (const dupe of dupes) {
            const key = [contact.id, dupe.id].sort().join(':');
            if (!seen.has(key)) {
              seen.add(key);
              pairs.push({ id: key, a: contact, b: dupe });
            }
          }
        }),
      );
      setDupePairs(pairs);
    } catch {
      toast.current?.show({ severity: 'error', summary: t('addressBook.quality.loadDupeFailed'), life: 3000 });
    } finally {
      setLoadingD(false);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: one-time load
  useEffect(() => { loadQuality(); loadDuplicates(); }, []);

  const visiblePairs = dupePairs.filter((p) => !dismissedPairs.has(p.id));

  return (
    <main style={fullWidthPage}>
      <Toast ref={toast} />
      <ConfirmDialog pt={{ root: { className: "g-confirm" } }} />

      <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--color-muted)' }}>
        <Link href="/address-book">{t('addressBook.title')}</Link> / {t('addressBook.quality.title')}
      </p>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, gap: 12 }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{t('addressBook.quality.title')}</h1>
        <Button
          label={t('addressBook.quality.scanCard')}
          icon="pi pi-camera"
          severity="secondary"
          outlined
          onClick={() => setScanOpen(true)}
        />
      </div>

      {/* ── Quality stats ── */}
      {loadingQ ? (
        <p style={{ color: 'var(--color-muted)' }}>{t('addressBook.quality.loadingStats')}</p>
      ) : quality ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 32 }}>
          <StatCard label={t('addressBook.quality.statTotal')} value={quality.total} total={quality.total} color="#2563eb" icon="pi-users" />
          <StatCard label={t('addressBook.quality.statNoEmail')} value={quality.noEmail} total={quality.total} color="#f59e0b" icon="pi-envelope" />
          <StatCard label={t('addressBook.quality.statNoPhone')} value={quality.noPhone} total={quality.total} color="#f59e0b" icon="pi-phone" />
          <StatCard label={t('addressBook.quality.statNoAddress')} value={quality.noAddress} total={quality.total} color="#d97706" icon="pi-map-marker" />
          <StatCard label={t('addressBook.quality.statNoOrg')} value={quality.noOrganization} total={quality.total} color="#d97706" icon="pi-building" />
          <StatCard label={t('addressBook.quality.statOverdue')} value={quality.overdue} total={quality.total} color="#dc2626" icon="pi-clock" />
          <StatCard label={t('addressBook.quality.statNoConsent')} value={quality.noConsent} total={quality.total} color="#dc2626" icon="pi-shield" />
          {quality.avgCompleteness !== undefined && (
            <div style={{
              border: '1px solid var(--color-border)', borderRadius: 10, padding: '16px 20px',
              display: 'flex', flexDirection: 'column', gap: 8, flex: '1 1 160px', minWidth: 140,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#22a06b' }}>
                <i className="pi pi-chart-pie" />
                <span style={{ fontSize: 12, fontWeight: 500 }}>{t('addressBook.quality.statAvgCompleteness')}</span>
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, color: quality.avgCompleteness >= 80 ? '#22a06b' : quality.avgCompleteness >= 40 ? '#d68800' : '#e24c4c' }}>
                {quality.avgCompleteness}%
              </div>
              <ProgressBar value={quality.avgCompleteness} showValue={false} style={{ height: 4 }} color={quality.avgCompleteness >= 80 ? '#22a06b' : quality.avgCompleteness >= 40 ? '#d68800' : '#e24c4c'} />
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{t('addressBook.quality.statAvgCompletenessHint')}</span>
            </div>
          )}
        </div>
      ) : null}

      {/* ── Health bar ── */}
      {quality && (
        <div style={{
          border: '1px solid var(--color-border)', borderRadius: 10, padding: '16px 20px',
          marginBottom: 24,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>
              <i className="pi pi-heart-fill" style={{ marginRight: 8, color: '#e24c4c' }} />
              {t('addressBook.quality.healthBarTitle')}
            </span>
            <span style={{
              fontWeight: 700, fontSize: 22,
              color: (quality.avgCompleteness ?? 0) >= 70 ? '#22a06b' : (quality.avgCompleteness ?? 0) >= 40 ? '#d68800' : '#e24c4c',
            }}>
              {quality.avgCompleteness ?? 0}%
            </span>
          </div>
          <ProgressBar
            value={quality.avgCompleteness ?? 0}
            showValue={false}
            style={{ height: 12, borderRadius: 6 }}
            color={(quality.avgCompleteness ?? 0) >= 70 ? '#22a06b' : (quality.avgCompleteness ?? 0) >= 40 ? '#d68800' : '#e24c4c'}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
            <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{t('addressBook.quality.healthLow')}</span>
            <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{t('addressBook.quality.healthAcceptable')}</span>
            <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{t('addressBook.quality.healthOptimal')}</span>
          </div>
        </div>
      )}

      {/* ── Duplicate pairs ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
          {t('addressBook.quality.potentialDuplicates')}
          {visiblePairs.length > 0 && (
            <span style={{ marginLeft: 8, background: '#fef3c7', color: '#92400e', borderRadius: 12, padding: '2px 10px', fontSize: 12 }}>
              {visiblePairs.length}
            </span>
          )}
        </h2>
        <Button
          icon="pi pi-refresh"
          size="small"
          text
          loading={loadingD}
          onClick={loadDuplicates}
          tooltip="Refresh"
        />
      </div>

      {loadingD ? (
        <p style={{ color: 'var(--color-muted)', fontSize: 13 }}>{t('addressBook.quality.scanning')}</p>
      ) : visiblePairs.length === 0 ? (
        <div style={{
          border: '1px solid var(--color-border)', borderRadius: 8, padding: 32, textAlign: 'center',
          color: 'var(--color-muted)', fontSize: 13,
        }}>
          <i className="pi pi-check-circle" style={{ fontSize: 24, color: '#16a34a', display: 'block', marginBottom: 8 }} />
          {t('addressBook.quality.noDuplicates')}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visiblePairs.map((pair) => (
            <DupePairRow
              key={pair.id}
              pair={pair}
              onMerged={() => {
                setDismissedPairs((s) => new Set([...s, pair.id]));
                loadQuality();
              }}
            />
          ))}
        </div>
      )}

      {/* ── Business card scanner dialog ── */}
      <AppDialog
        visible={scanOpen}
        onHide={() => setScanOpen(false)}
        header={t('addressBook.quality.scanCard')}
        style={{ width: 540, maxWidth: '95vw' }}
        modal
      >
        <BusinessCardScanner onDone={() => { setScanOpen(false); loadQuality(); }} />
      </AppDialog>
    </main>
  );
}
