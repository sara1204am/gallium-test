'use client';

/**
 * LogActivityDialog — shared dialog for logging an activity event.
 *
 * Features:
 * - Kind selector (direct / indirect).
 * - Beneficiary: locked chip when `lockBeneficiary` is set, else AutoComplete search.
 * - Center: Dropdown from listAvailableCenters; hidden/locked via `lockCenterId`.
 * - Activity: Dropdown; from listCenterActivities(enrollmentId) or listActivitiesByCenter(centerId).
 * - Date/time: Calendar with showTime, maxDate = now.
 * - Specialists: MultiSelect from listAssignableWorkers(officeId); defaults to current user.
 * - Hours: InputNumber.
 * - Delivery mode + location detail (direct only).
 * - Notes: InputTextarea.
 * - Find-similar advisory (non-blocking duplicate warning).
 * - Group mode: rendered as a disabled "coming soon" affordance (deferred to a follow-up).
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { AutoComplete, type AutoCompleteCompleteEvent } from 'primereact/autocomplete';
import { Button } from 'primereact/button';
import { Calendar } from 'primereact/calendar';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { MultiSelect } from 'primereact/multiselect';
import { SelectButton } from 'primereact/selectbutton';
import { AppDialog } from '@/components/ui/AppDialog';
import { useCatalogs } from '@/hooks/useCatalogs';
import { searchBeneficiaries, type BeneficiarySearchHit } from '@/lib/api/beneficiary';
import { listAvailableCenters, listCenterActivities, type ActivityRow } from '@/lib/api/beneficiary-case';
import {
  findSimilarActivity,
  listActivitiesByCenter,
  logActivityBatch,
  logActivityEvent,
  type ActivityBriefRow,
} from '@/lib/api/docs-hours';
import { listAssignableWorkers, type AssignableWorker } from '@/lib/api/staff';
import { useSession } from '@/hooks/useSession';

// ── Props ──────────────────────────────────────────────────────────────────────

export interface LogActivityDialogProps {
  visible: boolean;
  /** When set, the beneficiary field is locked to this value. */
  lockBeneficiary?: { id: string; name: string };
  /**
   * When set, the Center dropdown is hidden and this centerId is used.
   * Pair with enrollmentId to load activities via listCenterActivities.
   */
  lockCenterId?: string;
  /**
   * When provided alongside lockCenterId: loads activities via
   * listCenterActivities(bid, enrollmentId) instead of listActivitiesByCenter.
   */
  enrollmentId?: string;
  /**
   * Office id for specialist lookup. When absent, derived from the
   * selected beneficiary's officeId (from the search hit) or current user.
   */
  officeId?: string;
  /** Called after a successful log so the parent can refresh. */
  onLogged: () => void;
  /** Called when the user cancels. */
  onCancel?: () => void;
  /**
   * When true, a "Group session" affordance is shown (currently disabled —
   * full multi-beneficiary mode is deferred to a follow-up task).
   */
  allowGroup?: boolean;
}

// ── Helper types ───────────────────────────────────────────────────────────────

interface BeneficiaryOption {
  label: string;
  id: string;
  officeId: string | null;
}

interface CenterOption {
  label: string;
  value: string;
}

interface ActivityOption {
  label: string;
  value: string;
}

interface SpecialistOption {
  label: string;
  value: string;
}

// ── Component ──────────────────────────────────────────────────────────────────

export function LogActivityDialog({
  visible,
  lockBeneficiary,
  lockCenterId,
  enrollmentId,
  officeId: officeIdProp,
  onLogged,
  onCancel,
  allowGroup = false,
}: LogActivityDialogProps) {
  const t = useTranslations('case.logActivityDialog');
  const locale = useLocale();
  const { user } = useSession();

  // ── Form state ───────────────────────────────────────────────────────────────

  const [hoursKind, setHoursKind] = useState<'direct' | 'indirect'>('direct');

  // Beneficiary (single mode)
  const [beneficiaryQuery, setBeneficiaryQuery] = useState('');
  const [beneficiarySuggestions, setBeneficiarySuggestions] = useState<BeneficiaryOption[]>([]);
  const [selectedBeneficiary, setSelectedBeneficiary] = useState<BeneficiaryOption | null>(null);

  // Resolved ids
  const beneficiaryId: string | null = lockBeneficiary?.id ?? selectedBeneficiary?.id ?? null;
  const resolvedOfficeId: string | null =
    officeIdProp ??
    selectedBeneficiary?.officeId ??
    user?.officeIds?.[0] ??
    null;

  // Center
  const [centerId, setCenterId] = useState<string | null>(lockCenterId ?? null);

  // Activity
  const [activityId, setActivityId] = useState<string | null>(null);

  // Date/time (default = now)
  const [eventDate, setEventDate] = useState<Date>(new Date());

  // Specialists
  const [specialistIds, setSpecialistIds] = useState<string[]>([]);

  // Hours
  const [hours, setHours] = useState<number | null>(1);

  // Delivery mode + location detail (direct only)
  const [deliveryMode, setDeliveryMode] = useState<string | null>(null);
  const [locationDetail, setLocationDetail] = useState('');

  // Notes
  const [notes, setNotes] = useState('');

  // Submission
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Find-similar advisory
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const similarDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Reset on close ───────────────────────────────────────────────────────────

  const resetForm = useCallback(() => {
    setHoursKind('direct');
    setBeneficiaryQuery('');
    setBeneficiarySuggestions([]);
    setSelectedBeneficiary(null);
    setCenterId(lockCenterId ?? null);
    setActivityId(null);
    setEventDate(new Date());
    setSpecialistIds([]);
    setHours(1);
    setDeliveryMode(null);
    setLocationDetail('');
    setNotes('');
    setError(null);
    setDuplicateWarning(false);
  }, [lockCenterId]);

  // ── Data: available centers ──────────────────────────────────────────────────

  const centersQuery = useQuery({
    queryKey: ['available-centers', beneficiaryId],
    queryFn: () => listAvailableCenters(beneficiaryId as string),
    enabled: !!beneficiaryId && !lockCenterId,
    staleTime: 60_000,
  });

  const centerOptions: CenterOption[] = useMemo(
    () =>
      (centersQuery.data ?? []).map((c) => ({
        value: c.id,
        label:
          (c.nameTranslations as Record<string, string> | null)?.[locale] ??
          c.name,
      })),
    [centersQuery.data, locale],
  );

  // ── Data: activities ─────────────────────────────────────────────────────────

  // When enrollmentId is provided (locked center path): use listCenterActivities.
  // Otherwise, use listActivitiesByCenter when a centerId is selected.
  const activitiesByEnrollmentQuery = useQuery({
    queryKey: ['center-activities-enrollment', beneficiaryId, enrollmentId],
    queryFn: () => listCenterActivities(beneficiaryId as string, enrollmentId as string),
    enabled: !!beneficiaryId && !!enrollmentId,
    staleTime: 60_000,
  });

  const activitiesByCenterQuery = useQuery({
    queryKey: ['center-activities-by-center', beneficiaryId, centerId],
    queryFn: () => listActivitiesByCenter(beneficiaryId as string, centerId as string),
    enabled: !!beneficiaryId && !!centerId && !enrollmentId,
    staleTime: 60_000,
  });

  const rawActivities: (ActivityRow | ActivityBriefRow)[] = enrollmentId
    ? (activitiesByEnrollmentQuery.data ?? [])
    : (activitiesByCenterQuery.data ?? []);

  const activitiesLoading = enrollmentId
    ? activitiesByEnrollmentQuery.isLoading
    : activitiesByCenterQuery.isLoading;

  const activityOptions: ActivityOption[] = useMemo(
    () =>
      rawActivities.map((a) => ({
        value: a.id,
        label:
          (a.nameTranslations as Record<string, string> | null)?.[locale] ??
          a.name,
      })),
    [rawActivities, locale],
  );

  // ── Data: specialists ────────────────────────────────────────────────────────

  const specialistsQuery = useQuery({
    queryKey: ['assignable-workers', resolvedOfficeId],
    queryFn: () => listAssignableWorkers(resolvedOfficeId as string),
    enabled: !!resolvedOfficeId,
    staleTime: 120_000,
  });

  const specialistOptions: SpecialistOption[] = useMemo(
    () => (specialistsQuery.data ?? []).map((w: AssignableWorker) => ({ value: w.id, label: w.name })),
    [specialistsQuery.data],
  );

  // Default specialists to the current user when specialists load.
  useEffect(() => {
    if (specialistOptions.length > 0 && specialistIds.length === 0 && user?.id) {
      const matchesCurrentUser = specialistOptions.some((s) => s.value === user.id);
      if (matchesCurrentUser) setSpecialistIds([user.id]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specialistOptions.length, user?.id]);

  // ── Data: delivery mode catalog ──────────────────────────────────────────────

  const { byCode: catalogsByCode } = useCatalogs(['DELIVERY_MODE']);
  const deliveryModeOptions = useMemo(() => {
    const items = catalogsByCode['DELIVERY_MODE'] ?? [];
    return items.map((it) => ({
      value: it.code,
      label: (it.labelTranslations as Record<string, string> | null)?.[locale] ?? it.label ?? it.code,
    }));
  }, [catalogsByCode, locale]);

  // ── Kind options ─────────────────────────────────────────────────────────────

  const kindOptions = useMemo(
    () => [
      { value: 'direct', label: t('kindDirect') },
      { value: 'indirect', label: t('kindIndirect') },
    ],
    [t],
  );

  // ── Beneficiary autocomplete ─────────────────────────────────────────────────

  const handleBeneficiaryComplete = useCallback(async (e: AutoCompleteCompleteEvent) => {
    const q = e.query.trim();
    if (q.length < 2) {
      setBeneficiarySuggestions([]);
      return;
    }
    try {
      const hits = await searchBeneficiaries(q, 15);
      setBeneficiarySuggestions(
        hits.map((h) => ({
          id: h.id,
          officeId: h.officeId,
          label: [h.firstName, h.lastName].filter(Boolean).join(' ') || h.email || h.id,
        })),
      );
    } catch {
      setBeneficiarySuggestions([]);
    }
  }, []);

  const handleBeneficiarySelect = useCallback(
    (item: BeneficiaryOption) => {
      setSelectedBeneficiary(item);
      // Reset center + activity when beneficiary changes.
      // Preserve lockCenterId — it cannot be changed by the user and must stay in state
      // so that activitiesByCenterQuery remains enabled after a beneficiary switch.
      setCenterId(lockCenterId ?? null);
      setActivityId(null);
      setSpecialistIds([]);
    },
    [lockCenterId],
  );

  // ── Find-similar advisory ────────────────────────────────────────────────────

  useEffect(() => {
    if (!beneficiaryId || !activityId || hours === null || hours <= 0) {
      setDuplicateWarning(false);
      return;
    }
    if (similarDebounce.current) clearTimeout(similarDebounce.current);
    similarDebounce.current = setTimeout(async () => {
      try {
        const rows = await findSimilarActivity(beneficiaryId, {
          activityId,
          eventDate: eventDate.toISOString(),
          hours,
        });
        setDuplicateWarning(rows.length > 0);
      } catch {
        setDuplicateWarning(false);
      }
    }, 500);
    return () => {
      if (similarDebounce.current) clearTimeout(similarDebounce.current);
    };
  }, [beneficiaryId, activityId, hours, eventDate]);

  // ── Submit ────────────────────────────────────────────────────────────────────

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!beneficiaryId || !activityId || hours === null || hours <= 0) return;

    setSaving(true);
    setError(null);

    try {
      await logActivityEvent(beneficiaryId, {
        activityId,
        centerId: centerId ?? undefined,
        specialistIds: specialistIds.length > 0 ? specialistIds : undefined,
        hours,
        hoursKind,
        eventDate: eventDate.toISOString(),
        notes: notes.trim() || undefined,
        deliveryMode: hoursKind === 'direct' ? (deliveryMode ?? undefined) : undefined,
        locationDetail: hoursKind === 'direct' ? (locationDetail.trim() || undefined) : undefined,
      });

      resetForm();
      onLogged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  // ── Derived ───────────────────────────────────────────────────────────────────

  const submitDisabled =
    saving || !beneficiaryId || !activityId || hours === null || hours <= 0;

  // ── Field IDs for a11y ────────────────────────────────────────────────────────

  const beneficiaryFieldId = useId();
  const centerFieldId = useId();
  const activityFieldId = useId();
  const eventDateFieldId = useId();
  const specialistsFieldId = useId();
  const hoursFieldId = useId();
  const deliveryModeFieldId = useId();
  const locationDetailFieldId = useId();
  const notesFieldId = useId();

  // ── Render ────────────────────────────────────────────────────────────────────

  const dialogFooter = (
    <div style={S.footerActions}>
      {onCancel && (
        <Button
          type="button"
          label={t('cancel')}
          severity="secondary"
          outlined
          size="small"
          disabled={saving}
          onClick={() => { resetForm(); onCancel(); }}
        />
      )}
      <Button
        form="log-activity-form"
        type="submit"
        label={saving ? t('saving') : t('submit')}
        icon="pi pi-check"
        size="small"
        loading={saving}
        disabled={submitDisabled}
      />
    </div>
  );

  return (
    <AppDialog
      visible={visible}
      onHide={() => { resetForm(); onCancel?.(); }}
      header={t('title')}
      footer={dialogFooter}
      style={{ width: '560px', maxWidth: '95vw' }}
      blockScroll
      draggable={false}
      resizable={false}
    >
      <form id="log-activity-form" onSubmit={(e) => void handleSubmit(e)} style={S.form}>

        {/* 1. Kind */}
        <div style={S.field}>
          <span style={S.label}>{t('kind')}</span>
          <SelectButton
            value={hoursKind}
            options={kindOptions}
            onChange={(e) => { if (e.value) setHoursKind(e.value as 'direct' | 'indirect'); }}
            disabled={saving}
          />
        </div>

        {/* 2. Beneficiary */}
        <div style={S.field}>
          <label htmlFor={beneficiaryFieldId} style={S.label}>
            {t('beneficiary')}<span style={S.required}> *</span>
          </label>
          {lockBeneficiary ? (
            <div style={S.lockedChip}>
              <i className="pi pi-user" style={{ marginRight: 6 }} />
              {lockBeneficiary.name}
            </div>
          ) : (
            <AutoComplete
              inputId={beneficiaryFieldId}
              value={selectedBeneficiary ? selectedBeneficiary.label : beneficiaryQuery}
              suggestions={beneficiarySuggestions}
              field="label"
              completeMethod={handleBeneficiaryComplete}
              onChange={(e) => {
                const v = e.value as string | BeneficiaryOption;
                if (typeof v === 'string') {
                  setBeneficiaryQuery(v);
                  if (!v) setSelectedBeneficiary(null);
                } else {
                  setBeneficiaryQuery(v.label);
                }
              }}
              onSelect={(e) => handleBeneficiarySelect(e.value as BeneficiaryOption)}
              placeholder={t('beneficiaryPlaceholder')}
              dropdown
              disabled={saving}
              style={{ width: '100%' }}
              inputStyle={{ width: '100%' }}
            />
          )}
        </div>

        {/* Group session affordance (coming soon) */}
        {allowGroup && (
          <div style={S.groupSoon}>
            <i className="pi pi-users" style={{ marginRight: 6, opacity: 0.5 }} />
            <span style={{ opacity: 0.5 }}>{t('groupComingSoon')}</span>
          </div>
        )}

        {/* 3. Center (hidden when lockCenterId is set) */}
        {!lockCenterId && (
          <div style={S.field}>
            <label htmlFor={centerFieldId} style={S.label}>
              {t('center')}
            </label>
            <Dropdown
              inputId={centerFieldId}
              value={centerId}
              options={centerOptions}
              onChange={(e) => {
                setCenterId(e.value as string);
                setActivityId(null);
              }}
              placeholder={centersQuery.isLoading ? '…' : t('centerPlaceholder')}
              style={{ width: '100%' }}
              disabled={saving || !beneficiaryId || centersQuery.isLoading}
            />
          </div>
        )}

        {/* 4. Activity */}
        <div style={S.field}>
          <label htmlFor={activityFieldId} style={S.label}>
            {t('activity')}<span style={S.required}> *</span>
          </label>
          {activitiesLoading ? (
            <p style={S.hint}>{t('loadingActivities')}</p>
          ) : activityOptions.length === 0 && (centerId ?? lockCenterId) && !activitiesLoading ? (
            <p style={S.hint}>{t('noActivities')}</p>
          ) : (
            <Dropdown
              inputId={activityFieldId}
              value={activityId}
              options={activityOptions}
              onChange={(e) => setActivityId(e.value as string)}
              placeholder={t('activityPlaceholder')}
              style={{ width: '100%' }}
              disabled={saving || (!centerId && !lockCenterId) || activitiesLoading}
            />
          )}
        </div>

        {/* 5. Date/time */}
        <div style={S.field}>
          <label htmlFor={eventDateFieldId} style={S.label}>
            {t('eventDate')}
          </label>
          <Calendar
            inputId={eventDateFieldId}
            value={eventDate}
            onChange={(e) => { if (e.value instanceof Date) setEventDate(e.value); }}
            showTime
            hourFormat="24"
            maxDate={new Date()}
            disabled={saving}
            style={{ width: '100%' }}
            inputStyle={{ width: '100%' }}
          />
        </div>

        {/* 6. Specialists */}
        <div style={S.field}>
          <label htmlFor={specialistsFieldId} style={S.label}>
            {t('specialists')}
          </label>
          {specialistsQuery.isLoading ? (
            <p style={S.hint}>{t('loadingSpecialists')}</p>
          ) : (
            <MultiSelect
              inputId={specialistsFieldId}
              value={specialistIds}
              options={specialistOptions}
              onChange={(e) => setSpecialistIds(e.value as string[])}
              placeholder={t('specialistsPlaceholder')}
              display="chip"
              disabled={saving || !resolvedOfficeId}
              style={{ width: '100%' }}
            />
          )}
        </div>

        {/* 7. Hours */}
        <div style={S.field}>
          <label htmlFor={hoursFieldId} style={S.label}>
            {t('hours')}<span style={S.required}> *</span>
          </label>
          <InputNumber
            inputId={hoursFieldId}
            value={hours}
            onValueChange={(e) => setHours(e.value ?? null)}
            min={0.25}
            step={0.25}
            minFractionDigits={0}
            maxFractionDigits={2}
            useGrouping={false}
            disabled={saving}
            style={{ width: '100%' }}
          />
        </div>

        {/* 8. Delivery mode + location detail (direct only) */}
        {hoursKind === 'direct' && (
          <>
            <div style={S.field}>
              <label htmlFor={deliveryModeFieldId} style={S.label}>
                {t('deliveryMode')}
              </label>
              <Dropdown
                inputId={deliveryModeFieldId}
                value={deliveryMode}
                options={deliveryModeOptions}
                onChange={(e) => setDeliveryMode(e.value as string | null)}
                placeholder={t('deliveryModePlaceholder')}
                showClear
                style={{ width: '100%' }}
                disabled={saving}
              />
            </div>

            <div style={S.field}>
              <label htmlFor={locationDetailFieldId} style={S.label}>
                {t('locationDetail')}
              </label>
              <InputText
                id={locationDetailFieldId}
                value={locationDetail}
                onChange={(e) => setLocationDetail(e.target.value)}
                placeholder={t('locationDetailPlaceholder')}
                disabled={saving}
                style={{ width: '100%' }}
              />
            </div>
          </>
        )}

        {/* 9. Notes */}
        <div style={S.field}>
          <label htmlFor={notesFieldId} style={S.label}>
            {t('notes')}
          </label>
          <InputTextarea
            id={notesFieldId}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('notesPlaceholder')}
            rows={2}
            disabled={saving}
            style={{ width: '100%' }}
            autoResize
          />
        </div>

        {/* Find-similar advisory */}
        {duplicateWarning && (
          <div style={S.warning}>
            <i className="pi pi-exclamation-triangle" style={{ marginRight: 6 }} />
            {t('duplicateWarning')}
          </div>
        )}

        {/* Error */}
        {error && <p style={S.error}>{error}</p>}
      </form>
    </AppDialog>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 14, padding: '4px 0' },
  field: { display: 'flex', flexDirection: 'column', gap: 5 },
  label: { fontSize: 12, fontWeight: 600, color: 'var(--color-fg-2, #334155)' },
  required: { color: 'var(--color-danger, #dc2626)' },
  hint: { margin: 0, fontSize: 13, color: 'var(--color-muted)' },
  error: { margin: 0, fontSize: 13, color: 'var(--color-danger, #dc2626)' },
  warning: {
    display: 'flex',
    alignItems: 'center',
    fontSize: 13,
    color: 'var(--color-warning-fg, #92400e)',
    background: 'var(--color-warning-soft, #fffbeb)',
    border: '1px solid var(--color-warning-border, #fcd34d)',
    borderRadius: 6,
    padding: '8px 10px',
  },
  lockedChip: {
    display: 'inline-flex',
    alignItems: 'center',
    fontSize: 13,
    fontWeight: 600,
    color: 'var(--color-primary)',
    background: 'var(--color-primary-soft, #eff6ff)',
    border: '1px solid var(--color-primary-border, #bfdbfe)',
    borderRadius: 20,
    padding: '4px 12px',
    alignSelf: 'flex-start',
  },
  groupSoon: {
    display: 'flex',
    alignItems: 'center',
    fontSize: 12,
    color: 'var(--color-muted)',
    padding: '6px 0',
    cursor: 'not-allowed',
  },
  footerActions: { display: 'flex', gap: 8, justifyContent: 'flex-end' },
};
