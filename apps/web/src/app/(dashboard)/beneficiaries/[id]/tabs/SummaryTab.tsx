'use client';

import { useTranslations } from 'next-intl';
import type { BeneficiaryRow } from '@/lib/api/beneficiary';
import { formatDate } from '@/lib/format/datetime';
import { useBeneficiaryCatalogs } from '@/components/beneficiaries/useBeneficiaryCatalogs';

// Read-only profile summary (D1). The prototype renders this through the Form
// Engine in mode='view'; v1 renders a native field grid + completeness ring
// (DECISION: wiring Ga10FormsRenderer against the seeded beneficiary_base
// schema is a follow-up — see AGENTS.md).
export function SummaryTab({ beneficiary }: { beneficiary: BeneficiaryRow }) {
  const t = useTranslations('beneficiaries.summary');
  const { labelOf } = useBeneficiaryCatalogs();
  const fields: Array<[string, string | null | undefined]> = [
    [t('firstName'), beneficiary.firstName],
    [t('lastName'), beneficiary.lastName],
    [t('email'), beneficiary.email],
    [t('username'), beneficiary.username ? `@${beneficiary.username}` : null],
    [t('status'), beneficiary.status === 'active' ? t('active') : t('inactive')],
    [t('gender'), labelOf('GENDER', beneficiary.genderCt) || null],
    [t('grade'), labelOf('GRADE_LEVEL', beneficiary.gradeLevel) || null],
    [t('city'), labelOf('CITY', beneficiary.cityCt) || null],
    [t('teacher'), beneficiary.teacherCt],
    [t('maritalStatus'), labelOf('MARITAL_STATUS', beneficiary.maritalStatusCt) || null],
    [t('educationLevel'), labelOf('EDUCATION_LEVEL', beneficiary.educationLevelCt) || null],
    [t('country'), labelOf('COUNTRY', beneficiary.addressCountryCt) || null],
    [t('birthDate'), beneficiary.birthDate ? formatDate(beneficiary.birthDate) : null],
    [t('office'), beneficiary.office?.name],
  ];
  const filled = fields.filter(([, v]) => v).length;
  const pct = Math.round((filled / fields.length) * 100);
  const dash = (pct / 100) * 138.2;

  return (
    <div>
      <div className="mb-3 flex items-center gap-2.5 rounded-[10px] bg-[var(--fe-accent-soft,#eef2ff)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--fe-accent-ink,#312e81)]">
        <i className="pi pi-file-edit" aria-hidden />
        {t('feBanner')}
      </div>

      <div className="mb-4 rounded-xl border border-[var(--color-border)] bg-white shadow-sm">
        <div className="flex items-center gap-4 px-5 py-4">
          <div className="relative h-[52px] w-[52px]">
            <svg width="52" height="52" viewBox="0 0 52 52" className="-rotate-90" role="img" aria-label={t('completeness')}>
              <circle cx="26" cy="26" r="22" fill="none" stroke="#eef2ff" strokeWidth="6" />
              <circle cx="26" cy="26" r="22" fill="none" stroke="#4f46e5" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${dash} 999`} />
            </svg>
            <span className="absolute inset-0 grid place-items-center text-[13px] font-bold text-[#312e81]">{pct}%</span>
          </div>
          <div>
            <div className="font-bold">{t('completeness')}</div>
            <div className="text-[13px] text-[var(--color-muted)]">{t('completenessSub', { filled, total: fields.length })}</div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--color-border)] bg-white shadow-sm">
        <div className="grid gap-0.5 sm:grid-cols-2">
          {fields.map(([label, val]) => (
            <div key={label} className="rounded-lg px-4 py-3.5 hover:bg-[var(--color-surface-2,#f8fafc)]">
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">{label}</div>
              <div className={val ? 'text-[14.5px] font-medium' : 'text-[14.5px] italic text-[var(--color-muted-2,#94a3b8)]'}>
                {val || t('notProvided')}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
