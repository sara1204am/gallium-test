// Beneficiary detail workspace — a 7-tab surface (Summary, Notes, Forms,
// Documents, Alerts, Reports, History) with a page-wide collaborative notes
// overlay. Replaces the former portal-account-focused detail (the portal
// account management moved off this page in the redesign).
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { useToast } from '@/context/ToastContext';
import { ApiError } from '@/lib/api/client';
import { type BeneficiaryRow, getBeneficiary, restoreBeneficiary } from '@/lib/api/beneficiary';
import { trackRecentItem } from '@/hooks/useRecentItems';
import { BeneficiaryDetailHeader } from './BeneficiaryDetailHeader';
import { useNotesController } from './notes/useNotesController';
import { NotesOverlay } from './notes/NotesOverlay';
import { NoteEditor } from './notes/NoteEditor';
import { NotesTab } from './notes/NotesTab';
import { SummaryTab } from './tabs/SummaryTab';
import { FormsTab } from './tabs/FormsTab';
import { DocumentsTab } from './tabs/DocumentsTab';
import { AlertsTab } from './tabs/AlertsTab';
import { ReportsTab } from './tabs/ReportsTab';
import { HistoryTab } from './tabs/HistoryTab';
import { EnrollmentsTab } from './tabs/EnrollmentsTab';
import { PathwaysTab } from './tabs/PathwaysTab';
import { RequiredDocsTab } from './tabs/RequiredDocsTab';
import { HoursTab } from './tabs/HoursTab';
import { DonationsTab } from './tabs/DonationsTab';
import type { NoteColor } from '@/lib/api/beneficiary-detail';
import './beneficiary-detail.css';

const TABS = ['summary', 'notes', 'forms', 'documents', 'alerts', 'reports', 'history', 'enrollments', 'pathways', 'requiredDocs', 'hours', 'donations'] as const;
type Tab = (typeof TABS)[number];

const TAB_ICON: Record<Tab, string> = {
  summary: 'pi pi-file',
  notes: 'pi pi-bookmark',
  forms: 'pi pi-clipboard',
  documents: 'pi pi-folder',
  alerts: 'pi pi-bell',
  reports: 'pi pi-chart-bar',
  history: 'pi pi-history',
  enrollments: 'pi pi-sign-in',
  pathways: 'pi pi-directions',
  requiredDocs: 'pi pi-check-square',
  hours: 'pi pi-clock',
  donations: 'pi pi-gift',
};

export default function BeneficiaryDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations('beneficiaries.detail');
  const tTabs = useTranslations('beneficiaries.tabs');
  const toast = useToast();

  const [row, setRow] = useState<BeneficiaryRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [quickNote, setQuickNote] = useState(false);

  const initialTab = (searchParams.get('tab') as Tab) ?? 'summary';
  const [tab, setTab] = useState<Tab>(TABS.includes(initialTab) ? initialTab : 'summary');

  const canWrite = !!row && !row.softDelete;
  const notesCtl = useNotesController(id, canWrite);

  useEffect(() => {
    let cancelled = false;
    getBeneficiary(id, { includeDeleted: true })
      .then((r) => {
        if (cancelled) return;
        setRow(r);
        trackRecentItem({ href: `/beneficiaries/${id}`, label: [r.firstName, r.lastName].filter(Boolean).join(' ') || r.id, module: 'beneficiary' });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) setLoadError(t('errorNotFound'));
        else setLoadError(t('errorApi', { detail: e instanceof Error ? e.message : 'unknown' }));
      });
    return () => { cancelled = true; };
  }, [id, t]);

  // Refresh the header/summary when an edit completes in the modal route (it
  // can't update this client page's state directly).
  useEffect(() => {
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string }>).detail;
      if (detail?.id && detail.id !== id) return;
      getBeneficiary(id, { includeDeleted: true }).then(setRow).catch(() => {});
    };
    window.addEventListener('ga10:beneficiary-updated', onUpdated);
    return () => window.removeEventListener('ga10:beneficiary-updated', onUpdated);
  }, [id]);

  const selectTab = useCallback((next: Tab) => {
    setTab(next);
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    router.replace(`/beneficiaries/${id}?${params.toString()}`, { scroll: false });
  }, [id, router, searchParams]);

  const onRestore = async () => {
    setRestoring(true);
    try {
      await restoreBeneficiary(id);
      const refreshed = await getBeneficiary(id, { includeDeleted: false });
      setRow(refreshed);
      toast.success(t('restored'));
    } catch { toast.error(t('restoreFailed')); }
    finally { setRestoring(false); }
  };

  const addQuickNote = async (body: string, color: NoteColor) => {
    const off = notesCtl.notes.length % 5;
    const noteId = await notesCtl.addAt(40 + off * 26, 130 + off * 22, body, color);
    notesCtl.setOpen(true);
    setQuickNote(false);
    if (noteId) { notesCtl.flash(noteId); toast.success(t('noteAdded')); }
  };

  const counts = useMemo(() => ({ notes: notesCtl.notes.length }), [notesCtl.notes.length]);

  if (loadError) {
    return (
      <main className="px-8 py-6">
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{loadError}</div>
        <Link href="/beneficiaries" className="mt-3 inline-block text-sm text-[var(--color-primary)]">{t('backLink')}</Link>
      </main>
    );
  }
  if (!row) {
    return <main className="px-8 py-6"><p className="text-sm text-[var(--color-muted)]">{t('loading')}</p></main>;
  }

  const name = [row.firstName, row.lastName].filter(Boolean).join(' ') || row.username || row.id;

  return (
    <main className="bene-detail bene-scroll-root relative px-4 py-6 md:px-8">
      <nav className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium text-[var(--color-muted)]">
        <Link href="/" className="hover:text-[var(--color-primary)]">Gallium</Link>
        <span className="text-[var(--color-muted-2,#94a3b8)]">/</span>
        <Link href="/beneficiaries" className="hover:text-[var(--color-primary)]">{t('crumb')}</Link>
        <span className="text-[var(--color-muted-2,#94a3b8)]">/</span>
        <span className="truncate text-[var(--color-fg-2,#334155)]">{name}</span>
      </nav>

      {row.softDelete && (
        <div className="mb-4 flex items-center gap-3 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
          <span>{t('deletedBanner')}</span>
          <Button className="ml-auto" size="small" label={restoring ? t('restoring') : t('restore')} loading={restoring} onClick={onRestore} />
        </div>
      )}

      <BeneficiaryDetailHeader beneficiary={row} notesCtl={notesCtl} canWrite={canWrite} onAddNote={() => setQuickNote(true)} />

      {/* Mobile: horizontal pill tabs */}
      <div className="mt-5 flex gap-2 overflow-x-auto pb-1.5 lg:hidden">
        {TABS.map((id2) => (
          <button
            key={id2}
            type="button"
            onClick={() => selectTab(id2)}
            className={`inline-flex h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13.5px] font-semibold ${
              tab === id2 ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white' : 'border-[var(--color-border)] bg-white text-[var(--color-fg-2,#334155)]'
            }`}
          >
            <i className={TAB_ICON[id2]} aria-hidden />{tTabs(id2)}
          </button>
        ))}
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[212px_1fr]">
        {/* Desktop: left rail */}
        <nav className="sticky top-0 hidden flex-col gap-0.5 rounded-xl border border-[var(--color-border)] bg-white p-2 shadow-sm lg:flex">
          {TABS.map((id2) => (
            <button
              key={id2}
              type="button"
              onClick={() => selectTab(id2)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                tab === id2 ? 'bg-[var(--color-primary-soft,#eff4ff)] font-semibold text-[var(--color-primary)]' : 'text-[var(--color-fg-2,#334155)] hover:bg-[var(--color-surface-3,#f1f5f9)]'
              }`}
            >
              <i className={TAB_ICON[id2]} aria-hidden />
              <span>{tTabs(id2)}</span>
              {id2 === 'notes' && counts.notes > 0 && (
                <span className="ml-auto min-w-[22px] rounded-full bg-[var(--color-surface-3,#f1f5f9)] px-1.5 text-center text-xs font-bold text-[var(--color-muted-2,#94a3b8)]">{counts.notes}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="min-w-0">
          {tab === 'summary' && <SummaryTab beneficiary={row} />}
          {tab === 'notes' && <NotesTab ctl={notesCtl} beneficiaryId={id} officeName={row.office?.name ?? null} canWrite={canWrite} />}
          {tab === 'forms' && <FormsTab beneficiaryId={id} />}
          {tab === 'documents' && <DocumentsTab beneficiaryId={id} />}
          {tab === 'alerts' && <AlertsTab beneficiaryId={id} officeId={row.officeId} officeName={row.office?.name ?? null} />}
          {tab === 'reports' && <ReportsTab beneficiaryId={id} />}
          {tab === 'history' && <HistoryTab beneficiaryId={id} />}
          {tab === 'enrollments' && <EnrollmentsTab beneficiaryId={id} canWrite={canWrite} />}
          {tab === 'pathways' && <PathwaysTab beneficiaryId={id} canWrite={canWrite} />}
          {tab === 'requiredDocs' && <RequiredDocsTab beneficiaryId={id} />}
          {tab === 'hours' && <HoursTab beneficiaryId={id} canWrite={canWrite} />}
          {tab === 'donations' && <DonationsTab beneficiaryId={id} canWrite={canWrite} />}
        </div>
      </div>

      <NotesOverlay ctl={notesCtl} officeName={row.office?.name ?? null} canWrite={canWrite} />
      {quickNote && <NoteEditor onSubmit={addQuickNote} onCancel={() => setQuickNote(false)} />}
    </main>
  );
}
