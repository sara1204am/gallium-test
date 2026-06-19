'use client';

// LogCenterActivityForm — inline form for logging a center-scoped activity event.
// Rendered inside CenterTab when the "+ Add activity" button is toggled.
// Slice 3 will extend this with multi-specialist / deliveryMode / group features.

import { useId, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputNumber } from 'primereact/inputnumber';
import { InputTextarea } from 'primereact/inputtextarea';
import { SelectButton } from 'primereact/selectbutton';
import { listCenterActivities, type ActivityRow } from '@/lib/api/beneficiary-case';
import { logActivityEvent } from '@/lib/api/docs-hours';

// ── Props ──────────────────────────────────────────────────────────────────────

export interface LogCenterActivityFormProps {
  beneficiaryId: string;
  enrollmentId: string;
  centerId: string;
  /** Called after a successful log so the parent can refresh its feed. */
  onLogged: () => void;
  /** Hides the form panel when Cancel is clicked. */
  onCancel: () => void;
}

// ── Component ──────────────────────────────────────────────────────────────────

export function LogCenterActivityForm({
  beneficiaryId,
  enrollmentId,
  centerId,
  onLogged,
  onCancel,
}: LogCenterActivityFormProps) {
  const t = useTranslations('case.centerTab');
  const locale = useLocale();

  // ── Form state ───────────────────────────────────────────────────────────────
  const [activityId, setActivityId] = useState<string | null>(null);
  const [hours, setHours] = useState<number | null>(1);
  const [hoursKind, setHoursKind] = useState<'direct' | 'indirect'>('direct');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Data: center activities ──────────────────────────────────────────────────
  const activitiesQuery = useQuery({
    queryKey: ['center-activities', beneficiaryId, enrollmentId],
    queryFn: () => listCenterActivities(beneficiaryId, enrollmentId),
    staleTime: 60_000,
  });

  // ── Derived option lists ─────────────────────────────────────────────────────
  const activityOptions = useMemo(() => {
    return (activitiesQuery.data ?? []).map((a: ActivityRow) => {
      const label =
        (a.nameTranslations as Record<string, string> | null)?.[locale] ?? a.name;
      return { value: a.id, label };
    });
  }, [activitiesQuery.data, locale]);

  const kindOptions = [
    { value: 'direct', label: t('logForm.kindDirect') },
    { value: 'indirect', label: t('logForm.kindIndirect') },
  ];

  // ── Field IDs for a11y ───────────────────────────────────────────────────────
  const activityFieldId = useId();
  const hoursFieldId = useId();
  const notesFieldId = useId();

  // ── Submit ────────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activityId || hours === null || hours <= 0) return;

    setSaving(true);
    setError(null);

    try {
      await logActivityEvent(beneficiaryId, {
        activityId,
        centerId,
        hours,
        hoursKind,
        notes: notes.trim() || undefined,
      });

      // Reset form
      setActivityId(null);
      setHours(1);
      setHoursKind('direct');
      setNotes('');

      onLogged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const submitDisabled = saving || !activityId || hours === null || hours <= 0;

  return (
    <div style={S.panel}>
      <p style={S.panelTitle}>{t('logForm.title')}</p>

      <form onSubmit={(e) => void handleSubmit(e)} style={S.form}>
        {/* Activity picker */}
        <div style={S.field}>
          <label htmlFor={activityFieldId} style={S.label}>
            {t('logForm.activity')}
            <span style={S.required}> *</span>
          </label>
          {activitiesQuery.isLoading ? (
            <p style={S.hint}>{t('logForm.loadingActivities')}</p>
          ) : activityOptions.length === 0 && !activitiesQuery.isLoading ? (
            <p style={S.hint}>{t('logForm.noActivities')}</p>
          ) : (
            <Dropdown
              inputId={activityFieldId}
              value={activityId}
              options={activityOptions}
              onChange={(e) => setActivityId(e.value as string)}
              placeholder={t('logForm.activityPlaceholder')}
              style={{ width: '100%' }}
              disabled={saving}
            />
          )}
        </div>

        {/* Hours */}
        <div style={S.field}>
          <label htmlFor={hoursFieldId} style={S.label}>
            {t('logForm.hours')}
            <span style={S.required}> *</span>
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

        {/* Kind */}
        <div style={S.field}>
          <span style={S.label}>{t('logForm.kind')}</span>
          <SelectButton
            value={hoursKind}
            options={kindOptions}
            onChange={(e) => { if (e.value) setHoursKind(e.value as 'direct' | 'indirect'); }}
            disabled={saving}
          />
        </div>

        {/* Notes */}
        <div style={S.field}>
          <label htmlFor={notesFieldId} style={S.label}>
            {t('logForm.notes')}
          </label>
          <InputTextarea
            id={notesFieldId}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('logForm.notesPlaceholder')}
            rows={2}
            style={{ width: '100%' }}
            disabled={saving}
            autoResize
          />
        </div>

        {error && <p style={S.error}>{error}</p>}

        <div style={S.actions}>
          <Button
            type="submit"
            label={saving ? t('logForm.saving') : t('logForm.submit')}
            icon="pi pi-check"
            size="small"
            loading={saving}
            disabled={submitDisabled}
          />
          <Button
            type="button"
            label={t('logForm.cancel')}
            severity="secondary"
            outlined
            size="small"
            disabled={saving}
            onClick={onCancel}
          />
        </div>
      </form>
    </div>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  panel: {
    padding: '14px 16px',
    borderRadius: 8,
    border: '1px solid var(--color-primary-border, #bfdbfe)',
    background: 'var(--color-primary-soft, #eff6ff)',
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
  },
  panelTitle: {
    margin: 0,
    fontSize: 13,
    fontWeight: 700,
    color: 'var(--color-primary)',
  },
  form: { display: 'flex', flexDirection: 'column', gap: 14 },
  field: { display: 'flex', flexDirection: 'column', gap: 5 },
  label: { fontSize: 12, fontWeight: 600, color: 'var(--color-fg-2, #334155)' },
  required: { color: 'var(--color-danger, #dc2626)' },
  hint: { margin: 0, fontSize: 13, color: 'var(--color-muted)' },
  error: { margin: 0, fontSize: 13, color: 'var(--color-danger, #dc2626)' },
  actions: { display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 },
};
