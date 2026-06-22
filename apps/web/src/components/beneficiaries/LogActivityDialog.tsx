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
 * - Find-similar advisory (non-blocking duplicate warning, single mode only).
 * - Group mode: when allowGroup=true a toggle appears. When ON, beneficiary becomes a
 *   multi-chip selector and submit calls logActivityBatch(). Center/activity cascade is
 *   driven off the FIRST selected beneficiary (pragmatic — backend validates enrollment).
 *   hoursKind is locked to 'direct' for group sessions.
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
import { useToast } from '@/context/ToastContext';
import { useCatalogs } from '@/hooks/useCatalogs';
import { searchBeneficiaries } from '@/lib/api/beneficiary';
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
   * When true, a "Group session" toggle is shown. Switching it ON enables
   * multi-beneficiary mode: a multi-chip selector appears, kind is locked
   * to 'direct', and submit calls logActivityBatch().
   * Center/activity cascade drives off the first selected beneficiary.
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
  const toast = useToast();
  const { user } = useSession();

  // ── Group session toggle ─────────────────────────────────────────────────────

  const [groupMode, setGroupMode] = useState(false);

  // ── Form state ───────────────────────────────────────────────────────────────

  const [hoursKind, setHoursKind] = useState<'direct' | 'indirect'>('direct');

  // Beneficiary (single mode)
  const [beneficiaryQuery, setBeneficiaryQuery] = useState('');
  const [beneficiarySuggestions, setBeneficiarySuggestions] = useState<BeneficiaryOption[]>([]);
  const [selectedBeneficiary, setSelectedBeneficiary] = useState<BeneficiaryOption | null>(null);

  // Beneficiaries (group mode) — multi-chip array
  const [groupBeneficiaries, setGroupBeneficiaries] = useState<BeneficiaryOption[]>([]);
  const [groupBeneficiaryQuery, setGroupBeneficiaryQuery] = useState('');
  const [groupBeneficiarySuggestions, setGroupBeneficiarySuggestions] = useState<BeneficiaryOption[]>([]);

  // Resolved ids
  // In group mode, cascade is driven off the first selected beneficiary.
  const singleBeneficiaryId: string | null = lockBeneficiary?.id ?? selectedBeneficiary?.id ?? null;
  const groupPivotId: string | null = groupBeneficiaries[0]?.id ?? null;
  const beneficiaryId: string | null = groupMode ? groupPivotId : singleBeneficiaryId;

  const resolvedOfficeId: string | null =
    officeIdProp ??
    (groupMode ? groupBeneficiaries[0]?.officeId : selectedBeneficiary?.officeId) ??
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

  // Find-similar advisory (single mode only)
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const similarDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Reset on close ───────────────────────────────────────────────────────────

  const resetForm = useCallback(() => {
    setGroupMode(false);
    setHoursKind('direct');
    setBeneficiaryQuery('');
    setBeneficiarySuggestions([]);
    setSelectedBeneficiary(null);
    setGroupBeneficiaries([]);
    setGroupBeneficiaryQuery('');
    setGroupBeneficiarySuggestions([]);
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

  // Reset center+activity when group mode is toggled
  useEffect(() => {
    setCenterId(lockCenterId ?? null);
    setActivityId(null);
    setSpecialistIds([]);
  }, [groupMode, lockCenterId]);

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

  // ── Beneficiary autocomplete (shared logic) ──────────────────────────────────

  const doSearchBeneficiaries = useCallback(async (q: string): Promise<BeneficiaryOption[]> => {
    if (q.length < 2) return [];
    try {
      const hits = await searchBeneficiaries(q, 15);
      return hits.map((h) => ({
        id: h.id,
        officeId: h.officeId,
        label: [h.firstName, h.lastName].filter(Boolean).join(' ') || h.email || h.id,
      }));
    } catch {
      return [];
    }
  }, []);

  // Single-mode handlers
  const handleBeneficiaryComplete = useCallback(async (e: AutoCompleteCompleteEvent) => {
    const results = await doSearchBeneficiaries(e.query.trim());
    setBeneficiarySuggestions(results);
  }, [doSearchBeneficiaries]);

  const handleBeneficiarySelect = useCallback(
    (item: BeneficiaryOption) => {
      setSelectedBeneficiary(item);
      // Reset center + activity when beneficiary changes.
      setCenterId(lockCenterId ?? null);
      setActivityId(null);
      setSpecialistIds([]);
    },
    [lockCenterId],
  );

  // Group-mode handlers
  const handleGroupBeneficiaryComplete = useCallback(async (e: AutoCompleteCompleteEvent) => {
    const results = await doSearchBeneficiaries(e.query.trim());
    // Exclude already-added beneficiaries
    setGroupBeneficiarySuggestions(
      results.filter((r) => !groupBeneficiaries.some((b) => b.id === r.id)),
    );
  }, [doSearchBeneficiaries, groupBeneficiaries]);

  const handleGroupBeneficiaryAdd = useCallback(
    (item: BeneficiaryOption) => {
      setGroupBeneficiaries((prev) => {
        if (prev.some((b) => b.id === item.id)) return prev;
        const isFirst = prev.length === 0;
        const next = [...prev, item];
        // When first beneficiary added in group mode, reset cascade
        if (isFirst) {
          setCenterId(lockCenterId ?? null);
          setActivityId(null);
          setSpecialistIds([]);
        }
        return next;
      });
      setGroupBeneficiaryQuery('');
      setGroupBeneficiarySuggestions([]);
    },
    [lockCenterId],
  );

  const handleGroupBeneficiaryRemove = useCallback(
    (id: string) => {
      setGroupBeneficiaries((prev) => {
        const next = prev.filter((b) => b.id !== id);
        // If we removed the pivot (first beneficiary), reset cascade
        if (prev[0]?.id === id) {
          setCenterId(lockCenterId ?? null);
          setActivityId(null);
        }
        return next;
      });
    },
    [lockCenterId],
  );

  // ── Find-similar advisory (single mode only) ─────────────────────────────────

  useEffect(() => {
    if (groupMode) {
      setDuplicateWarning(false);
      return;
    }
    if (!singleBeneficiaryId || !activityId || hours === null || hours <= 0) {
      setDuplicateWarning(false);
      return;
    }
    if (similarDebounce.current) clearTimeout(similarDebounce.current);
    similarDebounce.current = setTimeout(async () => {
      try {
        const rows = await findSimilarActivity(singleBeneficiaryId, {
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
  }, [groupMode, singleBeneficiaryId, activityId, hours, eventDate]);

  // ── Submit ────────────────────────────────────────────────────────────────────

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (groupMode) {
      if (groupBeneficiaries.length === 0 || !activityId || hours === null || hours <= 0) return;

      setSaving(true);
      setError(null);

      try {
        await logActivityBatch({
          beneficiaryIds: groupBeneficiaries.map((b) => b.id),
          activityId,
          centerId: centerId ?? undefined,
          specialistIds: specialistIds.length > 0 ? specialistIds : undefined,
          hours,
          hoursKind: 'direct',
          eventDate: eventDate.toISOString(),
          notes: notes.trim() || undefined,
          deliveryMode: deliveryMode ?? undefined,
          locationDetail: locationDetail.trim() || undefined,
        });

        toast.success(t('logged'));
        resetForm();
        onLogged();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        toast.error(t('logFailed'), err instanceof Error ? err.message : undefined);
      } finally {
        setSaving(false);
      }
    } else {
      if (!singleBeneficiaryId || !activityId || hours === null || hours <= 0) return;

      setSaving(true);
      setError(null);

      try {
        await logActivityEvent(singleBeneficiaryId, {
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

        toast.success(t('logged'));
        resetForm();
        onLogged();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        toast.error(t('logFailed'), err instanceof Error ? err.message : undefined);
      } finally {
        setSaving(false);
      }
    }
  };

  // ── Derived ───────────────────────────────────────────────────────────────────

  const submitDisabled = groupMode
    ? saving || groupBeneficiaries.length === 0 || !activityId || hours === null || hours <= 0
    : saving || !singleBeneficiaryId || !activityId || hours === null || hours <= 0;

  // In group mode, kind is locked to 'direct'.
  const effectiveKind: 'direct' | 'indirect' = groupMode ? 'direct' : hoursKind;

  // ── Field IDs for a11y ────────────────────────────────────────────────────────

  const beneficiaryFieldId = useId();
  const groupBeneficiaryFieldId = useId();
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

        {/* Group session toggle */}
        {allowGroup && !lockBeneficiary && (
          <div style={S.groupToggleRow}>
            <button
              type="button"
              role="switch"
              aria-checked={groupMode}
              onClick={() => setGroupMode((v) => !v)}
              disabled={saving}
              style={{
                ...S.groupToggleBtn,
                background: groupMode ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #e2e8f0)',
              }}
            >
              <span
                style={{
                  ...S.groupToggleThumb,
                  transform: groupMode ? 'translateX(16px)' : 'translateX(2px)',
                }}
              />
            </button>
            <span style={S.groupToggleLabel}>
              <i className="pi pi-users" style={{ marginRight: 5 }} />
              {t('groupSession')}
            </span>
            {groupMode && (
              <span style={S.groupToggleHint}>{t('groupSessionHint')}</span>
            )}
          </div>
        )}

        {/* 1. Kind — hidden in group mode (locked to direct) */}
        {!groupMode && (
          <div style={S.field}>
            <span style={S.label}>{t('kind')}</span>
            <SelectButton
              value={hoursKind}
              options={kindOptions}
              onChange={(e) => { if (e.value) setHoursKind(e.value as 'direct' | 'indirect'); }}
              disabled={saving}
            />
          </div>
        )}

        {/* 2a. Beneficiary (single mode) */}
        {!groupMode && (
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
        )}

        {/* 2b. Beneficiaries (group mode) — multi-chip selector */}
        {groupMode && (
          <div style={S.field}>
            <label htmlFor={groupBeneficiaryFieldId} style={S.label}>
              {t('groupBeneficiaries')}<span style={S.required}> *</span>
            </label>

            {/* Chip list */}
            {groupBeneficiaries.length > 0 && (
              <div style={S.chipList}>
                {groupBeneficiaries.map((b, idx) => (
                  <span key={b.id} style={{ ...S.chip, ...(idx === 0 ? S.chipPivot : {}) }}>
                    <i className="pi pi-user" style={{ marginRight: 4, fontSize: 11 }} />
                    {b.label}
                    <button
                      type="button"
                      onClick={() => handleGroupBeneficiaryRemove(b.id)}
                      disabled={saving}
                      style={S.chipRemove}
                      aria-label={t('groupRemoveBeneficiary', { name: b.label })}
                    >
                      <i className="pi pi-times" style={{ fontSize: 10 }} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Search to add */}
            <AutoComplete
              inputId={groupBeneficiaryFieldId}
              value={groupBeneficiaryQuery}
              suggestions={groupBeneficiarySuggestions}
              field="label"
              completeMethod={handleGroupBeneficiaryComplete}
              onChange={(e) => {
                const v = e.value as string | BeneficiaryOption;
                if (typeof v === 'string') {
                  setGroupBeneficiaryQuery(v);
                }
              }}
              onSelect={(e) => handleGroupBeneficiaryAdd(e.value as BeneficiaryOption)}
              placeholder={t('groupAddBeneficiaryPlaceholder')}
              dropdown
              disabled={saving}
              style={{ width: '100%' }}
              inputStyle={{ width: '100%' }}
            />

            {groupBeneficiaries.length > 0 && (
              <p style={S.hint}>
                {t('groupCascadeNote')}
              </p>
            )}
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

        {/* 8. Delivery mode + location detail (direct / group mode) */}
        {effectiveKind === 'direct' && (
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

        {/* Find-similar advisory (single mode only) */}
        {!groupMode && duplicateWarning && (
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
  groupToggleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 0',
    borderBottom: '1px solid var(--color-border, #e2e8f0)',
    marginBottom: 2,
  },
  groupToggleBtn: {
    position: 'relative',
    width: 36,
    height: 20,
    borderRadius: 10,
    border: 'none',
    cursor: 'pointer',
    padding: 0,
    flexShrink: 0,
    transition: 'background 0.2s',
  },
  groupToggleThumb: {
    position: 'absolute',
    top: 2,
    width: 16,
    height: 16,
    borderRadius: '50%',
    background: '#fff',
    boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
    transition: 'transform 0.2s',
    display: 'block',
  },
  groupToggleLabel: {
    fontSize: 13,
    fontWeight: 600,
    color: 'var(--color-fg-2, #334155)',
  },
  groupToggleHint: {
    fontSize: 11,
    color: 'var(--color-muted)',
    marginLeft: 4,
  },
  chipList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    fontSize: 12,
    fontWeight: 500,
    color: 'var(--color-fg-2, #334155)',
    background: 'var(--color-surface-2, #f1f5f9)',
    border: '1px solid var(--color-border, #e2e8f0)',
    borderRadius: 14,
    padding: '3px 8px 3px 10px',
  },
  chipPivot: {
    color: 'var(--color-primary, #2563eb)',
    background: 'var(--color-primary-soft, #eff6ff)',
    border: '1px solid var(--color-primary-border, #bfdbfe)',
  },
  chipRemove: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 16,
    height: 16,
    borderRadius: '50%',
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    color: 'inherit',
    opacity: 0.6,
    padding: 0,
    marginLeft: 2,
  },
  footerActions: { display: 'flex', gap: 8, justifyContent: 'flex-end' },
};
