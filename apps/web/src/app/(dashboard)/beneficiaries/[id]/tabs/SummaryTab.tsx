'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { BeneficiaryRow } from '@/lib/api/beneficiary';
import { formatDate, formatTime } from '@/lib/format/datetime';
import { useBeneficiaryCatalogs } from '@/components/beneficiaries/useBeneficiaryCatalogs';
import { useCatalogs } from '@/hooks/useCatalogs';
import { listContacts, type Contact } from '@/lib/api/beneficiary-contact';
import { listHistory, type HistoryEntry } from '@/lib/api/beneficiary-detail';
import { OP_META, opKind } from './history-utils';

// ─── Primary contact card ─────────────────────────────────────────────────────

function PrimaryContactCard({
  beneficiaryId,
  relationshipLabel,
}: {
  beneficiaryId: string;
  relationshipLabel: (code: string) => string;
}) {
  const t = useTranslations('beneficiaries.summary');
  const [primary, setPrimary] = useState<Contact | null | undefined>(undefined);
  // undefined = loading, null = none found

  useEffect(() => {
    let cancelled = false;
    listContacts(beneficiaryId)
      .then((rows) => {
        if (cancelled) return;
        setPrimary(rows.find((c) => c.primaryContact) ?? null);
      })
      .catch(() => {
        if (!cancelled) setPrimary(null);
      });
    return () => { cancelled = true; };
  }, [beneficiaryId]);

  if (primary === undefined) return null; // loading silently

  if (!primary) return null; // no primary — skip card

  return (
    <div className="mb-4 rounded-xl border border-[var(--color-border)] bg-white shadow-sm">
      <div className="flex items-start gap-3 px-5 py-4">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--color-primary-soft,#eff4ff)] text-[14px] font-bold text-[var(--color-primary)]">
          {primary.firstName.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[13px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
              {t('primaryContact')}
            </span>
          </div>
          <div className="mt-0.5 text-[14.5px] font-medium">
            {primary.firstName} {primary.lastName}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[12.5px] text-[var(--color-muted)]">
            <span>{relationshipLabel(primary.relationship)}</span>
            {primary.phone && (
              <span className="flex items-center gap-1">
                <i className="pi pi-phone text-[10px]" aria-hidden />
                {primary.phone}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Activity feed ────────────────────────────────────────────────────────────

function ActivityFeed({
  beneficiaryId,
  onViewAll,
}: {
  beneficiaryId: string;
  onViewAll: () => void;
}) {
  const t = useTranslations('beneficiaries.summary');
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    listHistory(beneficiaryId, { limit: 8 })
      .then((page) => { if (!cancelled) setEntries(page.rows); })
      .catch(() => { if (!cancelled) setEntries([]); });
    return () => { cancelled = true; };
  }, [beneficiaryId]);

  if (entries === null) return null; // loading silently

  return (
    <div className="mt-4 rounded-xl border border-[var(--color-border)] bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-3">
        <h3 className="m-0 text-[14px] font-bold">{t('activityTitle')}</h3>
        <button
          type="button"
          onClick={onViewAll}
          className="text-[12.5px] font-semibold text-[var(--color-primary)] hover:underline"
        >
          {t('activityViewAll')}
        </button>
      </div>

      {entries.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-[var(--color-muted)]">{t('activityEmpty')}</p>
      ) : (
        <ul className="divide-y divide-[var(--color-border)]">
          {entries.map((e) => {
            const meta = OP_META[opKind(e.model, e.operation)];
            return (
              <li key={e.id} className="flex items-start gap-3 px-5 py-3">
                <div
                  className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${meta.cls}`}
                  aria-hidden
                >
                  <i className={`${meta.icon} text-[11px]`} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[13px]">
                    <b className="font-semibold">{e.actor?.name ?? t('system')}</b>{' '}
                    <span className="text-[var(--color-muted)]">{e.model} · {e.operation}</span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[var(--color-muted-2,#94a3b8)]">
                    {formatDate(e.createdAt)} {formatTime(e.createdAt).slice(0, 5)}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

// Read-only profile summary (D1). The prototype renders this through the Form
// Engine in mode='view'; v1 renders a native field grid + completeness ring
// (DECISION: wiring Ga10FormsRenderer against the seeded beneficiary_base
// schema is a follow-up — see AGENTS.md).
export function SummaryTab({
  beneficiary,
  beneficiaryId,
  onNavigateToHistory,
}: {
  beneficiary: BeneficiaryRow;
  beneficiaryId: string;
  onNavigateToHistory: () => void;
}) {
  const t = useTranslations('beneficiaries.summary');
  const locale = useLocale();
  const { labelOf } = useBeneficiaryCatalogs();

  // CONTACT_RELATIONSHIP catalog for the primary contact card
  const { byCode: catalogs } = useCatalogs(['CONTACT_RELATIONSHIP']);
  const relationshipLabel = useMemo(() => {
    return (code: string): string => {
      const items = catalogs['CONTACT_RELATIONSHIP'] ?? [];
      const item = items.find((i) => i.code === code);
      return (item?.labelTranslations as Record<string, string> | null)?.[locale]
        ?? item?.label
        ?? code;
    };
  }, [catalogs, locale]);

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

      {/* Primary contact — shown near the top if one exists */}
      <PrimaryContactCard
        beneficiaryId={beneficiaryId}
        relationshipLabel={relationshipLabel}
      />

      {/* Profile completeness ring */}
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

      {/* Field grid */}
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

      {/* Compact activity feed */}
      <ActivityFeed
        beneficiaryId={beneficiaryId}
        onViewAll={onNavigateToHistory}
      />
    </div>
  );
}
