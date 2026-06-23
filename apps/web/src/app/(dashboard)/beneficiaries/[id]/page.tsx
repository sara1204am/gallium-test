// Beneficiary detail workspace — a 7-tab surface (Summary, Notes, Forms,
// Documents, Alerts, Reports, History) with a page-wide collaborative notes
// overlay. Replaces the former portal-account-focused detail (the portal
// account management moved off this page in the redesign).
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { useToast } from '@/context/ToastContext';
import { ApiError } from '@/lib/api/client';
import { type BeneficiaryRow, getBeneficiary, restoreBeneficiary } from '@/lib/api/beneficiary';
import { listEnrollments, type EnrollmentRow } from '@/lib/api/beneficiary-case';
import { trackRecentItem } from '@/hooks/useRecentItems';
import { FormModalShell } from '@/components/modal/FormModalShell';
import { BeneficiaryFormEngine } from '@/components/beneficiaries/BeneficiaryFormEngine';
import { AddCenterForm } from '@/components/beneficiaries/AddCenterForm';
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
import { CenterTab } from './tabs/CenterTab';
import { PathwaysTab } from './tabs/PathwaysTab';
import { RequiredDocsTab } from './tabs/RequiredDocsTab';
import { HoursTab } from './tabs/HoursTab';
import { DonationsTab } from './tabs/DonationsTab';
import { PeopleTab } from './tabs/PeopleTab';
import { OutcomesTab } from './tabs/OutcomesTab';
import type { NoteColor } from '@/lib/api/beneficiary-detail';
import './beneficiary-detail.css';

const TABS = ['summary', 'people', 'notes', 'forms', 'documents', 'alerts', 'reports', 'history', 'enrollments', 'pathways', 'requiredDocs', 'hours', 'donations', 'outcomes'] as const;
type StaticTab = (typeof TABS)[number];
// Dynamic per-center tab keys are `enrollment_<uuid>`
type Tab = StaticTab | `enrollment_${string}`;

const TAB_ICON: Record<StaticTab, string> = {
  summary: 'pi pi-file',
  people: 'pi pi-users',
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
  outcomes: 'pi pi-chart-line',
};

export default function BeneficiaryDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations('beneficiaries.detail');
  const tTabs = useTranslations('beneficiaries.tabs');
  const locale = useLocale();
  const toast = useToast();

  const [row, setRow] = useState<BeneficiaryRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [quickNote, setQuickNote] = useState(false);
  // Programmatic modals (replace the former `@modal/(.)…` intercepted routes):
  // edit beneficiary + add-center enrollment picker.
  const [editOpen, setEditOpen] = useState(false);
  const [addCenterOpen, setAddCenterOpen] = useState(false);

  // Enrollments — fetched here so dynamic tabs can be built
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([]);
  // Tracks whether the initial enrollment fetch has completed at least once.
  // Used to prevent the correction effect from bouncing a valid-but-not-yet-
  // loaded enrollment key to 'enrollments' before the first fetch finishes.
  const enrollmentsLoadedRef = useRef(false);

  const reloadEnrollments = useCallback(async () => {
    try {
      const rows = await listEnrollments(id);
      enrollmentsLoadedRef.current = true;
      setEnrollments(rows);
    } catch {
      // non-fatal: tabs just won't render
      enrollmentsLoadedRef.current = true;
    }
  }, [id]);

  useEffect(() => {
    void reloadEnrollments();
  }, [reloadEnrollments]);

  // Derive the set of valid enrollment tab keys from current enrollments
  const enrollmentTabKeys = useMemo(
    () => new Set(enrollments.map((e) => `enrollment_${e.id}` as const)),
    [enrollments],
  );

  // Tab init — accept enrollment_* keys that exist in current enrollment set
  const rawTab = searchParams.get('tab') ?? 'summary';
  const isValidTab = (key: string): key is Tab =>
    (TABS as readonly string[]).includes(key) || enrollmentTabKeys.has(key as `enrollment_${string}`);

  const [tab, setTab] = useState<Tab>(isValidTab(rawTab) ? rawTab : 'summary');

  // Ref tracking the last enrollment_* key for which we already fired a reload,
  // so we don't enter a fetch loop if the key is still absent after loading.
  const pendingEnrollmentTabRef = useRef<string | null>(null);

  // Sync ?tab= URL param → tab state on every soft navigation.
  //
  // Three cases:
  //  1. rawTab is a known static or enrollment key → select it immediately.
  //  2. rawTab is an enrollment_* key not yet in enrollmentTabKeys → trigger a
  //     reload so the new enrollment appears; once enrollments update, either
  //     this effect re-runs (enrollmentTabKeys is NOT a dep — rawTab drives it)
  //     or the correction effect below picks it up.
  //  3. rawTab is neither — ignore (correction effect handles fallback).
  //
  // Loop-guard: pendingEnrollmentTabRef tracks the key we most recently
  // requested a reload for. We only call reloadEnrollments once per unique key.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally keyed on rawTab + enrollmentTabKeys; reloadEnrollments is stable
  useEffect(() => {
    if (isValidTab(rawTab)) {
      // Key is known right now — select it.
      pendingEnrollmentTabRef.current = null;
      setTab(rawTab);
    } else if (rawTab.startsWith('enrollment_') && pendingEnrollmentTabRef.current !== rawTab) {
      // Unknown enrollment tab — fetch enrollments so it can become known.
      // Guard: only fire once per distinct pending key.
      pendingEnrollmentTabRef.current = rawTab;
      void reloadEnrollments();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawTab, enrollmentTabKeys]);

  // After enrollments reload, if the pending rawTab is now valid, select it.
  // Also falls back to 'enrollments' for genuinely invalid keys — but ONLY
  // after enrollments have actually loaded, so we never bounce prematurely.
  useEffect(() => {
    if (!enrollmentsLoadedRef.current) return;
    if (!isValidTab(tab)) {
      // The active tab is invalid even after enrollments loaded → fall back.
      // If rawTab is now valid (the reload brought the key in), prefer rawTab.
      if (isValidTab(rawTab)) {
        setTab(rawTab);
      } else {
        setTab('enrollments');
      }
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: only recheck when enrollment keys change; rawTab read is intentional
  }, [enrollmentTabKeys]);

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

  // Helpers for per-center dynamic tabs
  const getCenterTabLabel = useCallback(
    (enrollment: EnrollmentRow): string => {
      const translations = enrollment.center.nameTranslations as Record<string, string> | null;
      return translations?.[locale] ?? enrollment.center.name;
    },
    [locale],
  );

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
      <div className="px-8 py-6">
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{loadError}</div>
        <Link href="/beneficiaries" className="mt-3 inline-block text-sm text-[var(--color-primary)]">{t('backLink')}</Link>
      </div>
    );
  }
  if (!row) {
    return <div className="px-8 py-6"><p className="text-sm text-[var(--color-muted)]">{t('loading')}</p></div>;
  }

  const name = [row.firstName, row.lastName].filter(Boolean).join(' ') || row.username || row.id;

  return (
    // Plain <div> (not a nested <main> — the AppShell already owns the page's
    // single <main> scroll container). `bene-detail` is the coordinate origin for
    // the absolutely-positioned notes overlay.
    <div className="bene-detail relative px-4 py-6 md:px-8">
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

      <BeneficiaryDetailHeader
        beneficiary={row}
        notesCtl={notesCtl}
        canWrite={canWrite}
        onAddNote={() => setQuickNote(true)}
        onEdit={() => setEditOpen(true)}
        onAddCenter={() => setAddCenterOpen(true)}
      />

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
        {/* Dynamic per-center tabs */}
        {enrollments.map((enr) => {
          const key = `enrollment_${enr.id}` as const;
          const isClosed = enr.status !== 'open';
          return (
            <button
              key={key}
              type="button"
              onClick={() => selectTab(key)}
              className={`inline-flex h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13.5px] font-semibold ${
                tab === key
                  ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white'
                  : isClosed
                    ? 'border-[var(--color-border)] bg-white text-[var(--color-muted)] opacity-60'
                    : 'border-[var(--color-border)] bg-white text-[var(--color-fg-2,#334155)]'
              }`}
            >
              <i className={enr.center.icon ?? 'pi pi-building'} aria-hidden />
              {getCenterTabLabel(enr)}
            </button>
          );
        })}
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
          {/* Dynamic per-center tabs in rail */}
          {enrollments.length > 0 && (
            <div className="my-1 border-t border-[var(--color-border)]" />
          )}
          {enrollments.map((enr) => {
            const key = `enrollment_${enr.id}` as const;
            const isClosed = enr.status !== 'open';
            return (
              <button
                key={key}
                type="button"
                onClick={() => selectTab(key)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                  tab === key
                    ? 'bg-[var(--color-primary-soft,#eff4ff)] font-semibold text-[var(--color-primary)]'
                    : isClosed
                      ? 'text-[var(--color-muted)] opacity-60 hover:bg-[var(--color-surface-3,#f1f5f9)]'
                      : 'text-[var(--color-fg-2,#334155)] hover:bg-[var(--color-surface-3,#f1f5f9)]'
                }`}
              >
                <i className={enr.center.icon ?? 'pi pi-building'} aria-hidden />
                <span className="truncate">{getCenterTabLabel(enr)}</span>
                {isClosed && (
                  <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">✕</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="min-w-0">
          {tab === 'summary' && <SummaryTab beneficiary={row} beneficiaryId={id} onNavigateToHistory={() => selectTab('history')} />}
          {tab === 'people' && <PeopleTab beneficiaryId={id} canWrite={canWrite} />}
          {tab === 'notes' && <NotesTab ctl={notesCtl} beneficiaryId={id} officeName={row.office?.name ?? null} canWrite={canWrite} />}
          {tab === 'forms' && <FormsTab beneficiaryId={id} />}
          {tab === 'documents' && <DocumentsTab beneficiaryId={id} />}
          {tab === 'alerts' && <AlertsTab beneficiaryId={id} officeId={row.officeId} officeName={row.office?.name ?? null} />}
          {tab === 'reports' && <ReportsTab beneficiaryId={id} />}
          {tab === 'history' && <HistoryTab beneficiaryId={id} />}
          {tab === 'enrollments' && <EnrollmentsTab beneficiaryId={id} canWrite={canWrite} onSelectEnrollment={(eid) => selectTab(`enrollment_${eid}`)} onAddCenter={() => setAddCenterOpen(true)} />}
          {tab === 'pathways' && <PathwaysTab beneficiaryId={id} canWrite={canWrite} />}
          {tab === 'requiredDocs' && <RequiredDocsTab beneficiaryId={id} />}
          {tab === 'hours' && <HoursTab beneficiaryId={id} beneficiaryName={name} canWrite={canWrite} />}
          {tab === 'donations' && <DonationsTab beneficiaryId={id} canWrite={canWrite} />}
          {tab === 'outcomes' && <OutcomesTab beneficiaryId={id} riskLevelCt={row?.riskLevelCt} />}
          {tab.startsWith('enrollment_') && (() => {
            const eid = tab.slice('enrollment_'.length);
            const enr = enrollments.find((e) => e.id === eid);
            if (!enr) return <EnrollmentsTab beneficiaryId={id} canWrite={canWrite} onSelectEnrollment={(e) => selectTab(`enrollment_${e}`)} onAddCenter={() => setAddCenterOpen(true)} />;
            return (
              <CenterTab
                beneficiaryId={id}
                beneficiaryName={name}
                enrollmentId={eid}
                enrollment={enr}
                canWrite={canWrite}
                onChanged={reloadEnrollments}
              />
            );
          })()}
        </div>
      </div>

      <NotesOverlay ctl={notesCtl} officeName={row.office?.name ?? null} canWrite={canWrite} />
      {quickNote && <NoteEditor onSubmit={addQuickNote} onCancel={() => setQuickNote(false)} />}

      {/* Edit beneficiary — programmatic modal (replaces the @modal/(.)…/edit
          route). The form body invalidates its own queries and emits
          `ga10:beneficiary-updated`, which the effect above uses to refresh `row`. */}
      <FormModalShell
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        titleKey="beneficiaries.modal.editTitle"
        size="lg"
        formId="beneficiary-form"
        submitLabelKey="beneficiaries.form.actions.save"
      >
        {({ onDone, onDirtyChange, onSavingChange, formId }) => (
          <BeneficiaryFormEngine
            mode="edit"
            id={id}
            onDone={onDone}
            onDirtyChange={onDirtyChange}
            onSavingChange={onSavingChange}
            formId={formId}
          />
        )}
      </FormModalShell>

      {/* Add center — programmatic modal (replaces the @modal/(.)…/add-center
          route). On success the form hands back the new enrollment id so we close,
          reload enrollments and switch to the new center tab. */}
      <FormModalShell
        visible={addCenterOpen}
        onClose={() => setAddCenterOpen(false)}
        titleKey="case.addCenter.modal.title"
        size="md"
        formId="add-center-form"
        submitLabelKey="case.addCenter.submit"
      >
        {({ onDone, onDirtyChange, onSavingChange, formId }) => (
          <AddCenterForm
            beneficiaryId={id}
            onDone={onDone}
            onDirtyChange={onDirtyChange}
            onSavingChange={onSavingChange}
            formId={formId}
            onSuccess={(enrollmentId) => {
              setAddCenterOpen(false);
              void reloadEnrollments().then(() => selectTab(`enrollment_${enrollmentId}`));
            }}
          />
        )}
      </FormModalShell>
    </div>
  );
}
