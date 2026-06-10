'use client';

import Link from 'next/link';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import type { BeneficiaryRow } from '@/lib/api/beneficiary';
import { BeneficiaryAvatar } from '@/components/beneficiaries/BeneficiaryAvatar';
import { StatusBadge } from '@/components/beneficiaries/StatusBadge';
import { TagChip } from '@/components/beneficiaries/TagChip';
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
  const name = [b.firstName, b.lastName].filter(Boolean).join(' ') || b.username || b.id;
  const age = ageFrom(b.birthDate);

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
        </div>
        {b.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {b.tags.map((tag) => <TagChip key={tag} tag={tag} />)}
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-[12.5px] font-semibold text-sky-600" title={t('liveTitle')}>
          <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />
          {t('live')}
        </span>
        {canWrite && (
          <Button label={t('addNote')} icon="pi pi-bookmark" severity="secondary" outlined onClick={onAddNote} />
        )}
        <Button
          label={t('notes')}
          icon={notesCtl.open ? 'pi pi-eye-slash' : 'pi pi-eye'}
          severity="secondary"
          outlined={!notesCtl.open}
          badge={notesCtl.notes.length > 0 ? String(notesCtl.notes.length) : undefined}
          onClick={() => notesCtl.setOpen((o) => !o)}
        />
        {!b.softDelete && (
          <Link href={`/beneficiaries/${b.id}/edit`}>
            <Button label={t('edit')} icon="pi pi-pencil" />
          </Link>
        )}
      </div>
    </div>
  );
}
