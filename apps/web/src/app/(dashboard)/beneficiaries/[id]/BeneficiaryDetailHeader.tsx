'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';

type RiskLevel = 'none' | 'low' | 'medium' | 'high' | 'critical';

function getRiskClasses(level: string): string {
  switch (level) {
    case 'low': return 'bg-green-100 text-green-800';
    case 'medium': return 'bg-amber-100 text-amber-800';
    case 'high': return 'bg-orange-100 text-orange-800';
    case 'critical': return 'bg-red-100 text-red-800';
    default: return 'bg-slate-100 text-slate-600';
  }
}

function isRiskLevel(v: string): v is RiskLevel {
  return ['none', 'low', 'medium', 'high', 'critical'].includes(v);
}
import type { BeneficiaryRow } from '@/lib/api/beneficiary';
import { caseAction, getClosePreconditions, type ClosePreconditions } from '@/lib/api/beneficiary-case';
import { BeneficiaryAvatar } from '@/components/beneficiaries/BeneficiaryAvatar';
import { StatusBadge } from '@/components/beneficiaries/StatusBadge';
import { TagChip } from '@/components/beneficiaries/TagChip';
import { LogActivityDialog } from '@/components/beneficiaries/LogActivityDialog';
import type { NotesController } from './notes/useNotesController';

interface HeaderProps {
  beneficiary: BeneficiaryRow;
  notesCtl: NotesController;
  canWrite: boolean;
  onAddNote: () => void;
}

function ageFrom(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

export function BeneficiaryDetailHeader({ beneficiary: b, notesCtl, canWrite, onAddNote }: HeaderProps) {
  const t = useTranslations('beneficiaries.detail');
  const tCase = useTranslations('case');
  const tRisk = useTranslations('beneficiaries.risk');
  const router = useRouter();
  const name = [b.firstName, b.lastName].filter(Boolean).join(' ') || b.username || b.id;
  const age = ageFrom(b.birthDate);

  const [pre, setPre] = useState<ClosePreconditions | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showLogHours, setShowLogHours] = useState(false);

  const caseStatus = b.caseStatus ?? 'open';

  useEffect(() => {
    if (!canWrite || b.softDelete) return;
    getClosePreconditions(b.id)
      .then(setPre)
      .catch(() => { /* non-fatal: buttons still render, Close will be disabled */ });
  }, [b.id, b.softDelete, canWrite, caseStatus]);

  const runCaseAction = async (action: 'close' | 'reopen' | 'archive' | 'unarchive') => {
    setBusy(true);
    setActionError(null);
    try {
      await caseAction(b.id, action);
      router.refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const closeBlocked = !pre?.canClose;
  const closeTitle = (pre && !pre.canClose)
    ? tCase('lifecycle.closeBlockedDetail', {
        activeEnrollments: pre.activeEnrollments,
        missingRequiredDocs: pre.missingRequiredDocs,
      })
    : undefined;

  return (
    <div className="flex flex-col items-start gap-5 rounded-xl border border-[var(--color-border)] bg-white p-6 shadow-sm md:flex-row">
      <BeneficiaryAvatar name={name} seed={b.id} size={92} />

      <div className="min-w-0 flex-1">
        <h1 className="m-0 flex flex-wrap items-center gap-3 text-[22px] font-bold tracking-tight">
          {name}
          <StatusBadge status={b.softDelete ? 'deleted' : b.status} />
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-[var(--color-muted)]">
          {b.email && <span className="inline-flex items-center gap-1.5"><i className="pi pi-envelope text-xs" />{b.email}</span>}
          {b.office?.name && <span className="inline-flex items-center gap-1.5"><i className="pi pi-building text-xs" />{b.office.name}</span>}
          {(age !== null || b.gradeLevel) && (
            <span className="inline-flex items-center gap-1.5">
              <i className="pi pi-id-card text-xs" />
              {[age !== null ? t('years', { age }) : null, b.gradeLevel].filter(Boolean).join(' · ')}
            </span>
          )}
          {b.caseCode && (
            <span className="inline-flex items-center gap-1.5">
              <i className="pi pi-tag text-xs" />
              <span className="font-mono text-[12.5px]">{t('caseCode')}: {b.caseCode}</span>
            </span>
          )}
          {b.riskLevelCt && (
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${getRiskClasses(b.riskLevelCt)}`}>
              <i className="pi pi-shield text-[10px]" aria-hidden />
              {tRisk('risk')}: {tRisk(isRiskLevel(b.riskLevelCt) ? b.riskLevelCt : 'none')}
            </span>
          )}
        </div>
        {b.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {b.tags.map((tag) => <TagChip key={tag} tag={tag} />)}
          </div>
        )}
        {actionError && (
          <p className="mt-2 text-[12px] text-red-600">{actionError}</p>
        )}
      </div>

      {/* Action toolbar — wraps cleanly so the name column keeps room to breathe */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 md:max-w-[420px] lg:max-w-none">
        {caseStatus === 'open' && !b.softDelete && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-[12.5px] font-semibold text-sky-600" title={t('liveTitle')}>
            <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />
            {t('live')}
          </span>
        )}
        {canWrite && !b.softDelete && (
          <Button label={t('logHours')} icon="pi pi-clock" severity="secondary" outlined onClick={() => setShowLogHours(true)} />
        )}
        {canWrite && (
          <Button label={t('addNote')} icon="pi pi-bookmark" severity="secondary" outlined onClick={onAddNote} />
        )}
        {/* Fix 2: replace <Link><Button/></Link> (invalid <a><button>) with router.push */}
        {canWrite && !b.softDelete && (
          <Button
            label={t('addCenter')}
            icon="pi pi-building"
            severity="secondary"
            outlined
            onClick={() => router.push(`/beneficiaries/${b.id}/add-center`)}
          />
        )}
        <Button
          label={t('notes')}
          icon={notesCtl.open ? 'pi pi-eye-slash' : 'pi pi-eye'}
          severity="secondary"
          outlined={!notesCtl.open}
          badge={notesCtl.notes.length > 0 ? String(notesCtl.notes.length) : undefined}
          onClick={() => notesCtl.setOpen((o) => !o)}
        />
        {canWrite && !b.softDelete && (
          <>
            {caseStatus !== 'closed' && caseStatus !== 'archived' && (
              <Button
                label={tCase('lifecycle.close')}
                icon="pi pi-lock"
                severity="warning"
                outlined
                disabled={busy || closeBlocked}
                title={closeTitle}
                onClick={() => runCaseAction('close')}
              />
            )}
            {caseStatus === 'closed' && (
              <Button
                label={tCase('lifecycle.reopen')}
                icon="pi pi-lock-open"
                severity="success"
                outlined
                disabled={busy}
                onClick={() => runCaseAction('reopen')}
              />
            )}
            {caseStatus !== 'archived' && (
              <Button
                label={tCase('lifecycle.archive')}
                icon="pi pi-inbox"
                severity="secondary"
                outlined
                disabled={busy}
                onClick={() => runCaseAction('archive')}
              />
            )}
            {caseStatus === 'archived' && (
              <Button
                label={tCase('lifecycle.unarchive')}
                icon="pi pi-inbox"
                severity="secondary"
                outlined
                disabled={busy}
                onClick={() => runCaseAction('unarchive')}
              />
            )}
          </>
        )}
        {/* Fix 2: replace <Link><Button/></Link> (invalid <a><button>) with router.push */}
        {!b.softDelete && (
          <Button
            label={t('edit')}
            icon="pi pi-pencil"
            onClick={() => router.push(`/beneficiaries/${b.id}/edit`)}
          />
        )}
      </div>

      <LogActivityDialog
        visible={showLogHours}
        lockBeneficiary={{ id: b.id, name }}
        officeId={b.officeId ?? undefined}
        onLogged={() => { setShowLogHours(false); router.refresh(); }}
        onCancel={() => setShowLogHours(false)}
        allowGroup={false}
      />
    </div>
  );
}
