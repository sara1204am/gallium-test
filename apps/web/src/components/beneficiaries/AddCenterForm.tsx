// AddCenterForm — chrome-agnostic body for the "Add Center" enrollment picker.
//
// Used by both the intercepting modal route
//   @modal/(.)beneficiaries/[id]/add-center/page.tsx
// and the full-page fallback
//   beneficiaries/[id]/add-center/page.tsx
//
// The form lets a staff member:
//   1. Pick a center from those available for the beneficiary's office
//      (already-open enrollments are excluded from the options).
//   2. Optionally supply: enrollment reason, recommended-by, notes.
//   3. On success, does router.replace → /beneficiaries/<id>?tab=enrollment_<newId>
//      so the user lands directly on the new center tab. The shell's `onDone`
//      prop is NOT called on the success path (navigation replaces the route).
'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { useCatalogs } from '@/hooks/useCatalogs';
import {
  enroll,
  listAvailableCenters,
  listEnrollments,
  type CenterInfo,
  type ServiceInfo,
} from '@/lib/api/beneficiary-case';

// ── Schema ─────────────────────────────────────────────────────────────────────

const addCenterSchema = z.object({
  centerId: z.string().min(1),
  enrollmentReasonCode: z.string().nullable().optional(),
  recommendedBy: z.string().max(255).optional(),
  notes: z.string().max(20000).optional(),
});

type AddCenterFormValues = z.infer<typeof addCenterSchema>;

// ── Types ──────────────────────────────────────────────────────────────────────

interface CenterOption {
  value: string; // center id
  label: string;
}

interface ReasonOption {
  value: string; // catalog item code
  label: string;
}

// ── Props ──────────────────────────────────────────────────────────────────────

export interface AddCenterFormProps {
  beneficiaryId: string;
  /** Reserved for shell teardown (e.g. closing a modal on cancel/error).
   *  NOTE: NOT called on the success path — on success the form navigates via
   *  router.replace to the new center tab, which unmounts the modal naturally. */
  onDone: () => void;
  /** Propagates dirty state up to the shell's guard. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Propagates saving state up to the shell footer's spinner. */
  onSavingChange?: (saving: boolean) => void;
  /** Form `id` so the shell's external Submit button can target it. */
  formId?: string;
  /**
   * Programmatic-modal success hook. When provided, it is called with the new
   * enrollment id on success INSTEAD of navigating — the host (a state-driven
   * `<FormModal>`) closes itself and switches to the new center tab. When absent
   * (full-page fallback), the form navigates to the new center tab itself.
   */
  onSuccess?: (enrollmentId: string) => void;
}

// ── Component ──────────────────────────────────────────────────────────────────

export function AddCenterForm({
  beneficiaryId,
  onDone,
  onDirtyChange,
  onSavingChange,
  formId,
  onSuccess,
}: AddCenterFormProps) {
  const t = useTranslations('case.addCenter');
  const locale = useLocale();
  const router = useRouter();

  // ── Form ─────────────────────────────────────────────────────────────────────
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { isDirty, isValid },
  } = useForm<AddCenterFormValues>({
    resolver: zodResolver(addCenterSchema),
    defaultValues: {
      centerId: '',
      enrollmentReasonCode: null,
      recommendedBy: '',
      notes: '',
    },
    mode: 'onChange',
  });

  // Propagate dirty + saving up to shell
  useEffect(() => { onDirtyChange?.(isDirty); }, [isDirty, onDirtyChange]);
  useEffect(() => { onSavingChange?.(saving); }, [saving, onSavingChange]);

  // ── Data: available centers ───────────────────────────────────────────────────
  const centersQuery = useQuery({
    queryKey: ['available-centers', beneficiaryId],
    queryFn: () => listAvailableCenters(beneficiaryId),
    staleTime: 60_000,
  });

  // ── Data: existing open enrollments (to exclude already-enrolled centers) ────
  const enrollmentsQuery = useQuery({
    queryKey: ['enrollments', beneficiaryId],
    queryFn: () => listEnrollments(beneficiaryId),
    staleTime: 30_000,
  });

  // ── Data: ENROLLMENT_REASON catalog ─────────────────────────────────────────
  const { byCode: catalogs, isLoading: catalogLoading } = useCatalogs(['ENROLLMENT_REASON']);

  // ── Derived option lists ─────────────────────────────────────────────────────
  const openCenterIds = useMemo(
    () => new Set((enrollmentsQuery.data ?? []).filter((e) => e.status === 'open').map((e) => e.centerId)),
    [enrollmentsQuery.data],
  );

  const centerOptions: CenterOption[] = useMemo(() => {
    return (centersQuery.data ?? [])
      .filter((c) => !openCenterIds.has(c.id))
      .map((c) => {
        const translations = c.nameTranslations as Record<string, string> | null;
        const label = translations?.[locale] ?? c.name;
        return { value: c.id, label };
      });
  }, [centersQuery.data, openCenterIds, locale]);

  const reasonOptions: ReasonOption[] = useMemo(() => {
    const items = catalogs['ENROLLMENT_REASON'] ?? [];
    return items.map((it) => ({
      value: it.code,
      label: (it.labelTranslations as Record<string, string> | null)?.[locale] ?? it.label ?? it.code,
    }));
  }, [catalogs, locale]);

  // ── IDs for label associations ───────────────────────────────────────────────
  const centerSelectId = useId();
  const reasonSelectId = useId();
  const recommendedById = useId();
  const notesId = useId();

  // ── Submit ────────────────────────────────────────────────────────────────────
  const onSubmit = async (values: AddCenterFormValues) => {
    setSaving(true);
    setServerError(null);
    try {
      const row = await enroll(beneficiaryId, {
        centerId: values.centerId,
        enrollmentReasonCode: values.enrollmentReasonCode ?? null,
        recommendedBy: values.recommendedBy?.trim() || null,
        notes: values.notes?.trim() || null,
      });
      // Clear dirty state before navigating so FormPageShell's unsaved-changes
      // guard does not fire a window.confirm on the success path.
      onDirtyChange?.(false);
      // Programmatic modal: hand the new enrollment id back to the host so it can
      // close the dialog and switch tabs. No navigation here (the host page is
      // already mounted and owns the tab state).
      if (onSuccess) {
        onSuccess(row.id);
        return;
      }
      // Replace the modal/form route with the new center-tab URL so that the
      // user lands directly on the CenterTab workspace after enrollment.
      // Using router.replace (not push) avoids an extra back-stack entry, and
      // calling router.refresh() tells Next.js to re-fetch the page without a
      // full reload — this works for both the intercepting modal path and the
      // full-page fallback path.
      router.replace(`/beneficiaries/${beneficiaryId}?tab=enrollment_${row.id}`);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  const isLoading = centersQuery.isLoading || enrollmentsQuery.isLoading || catalogLoading;
  const submitDisabled = saving || !isValid || isLoading;

  return (
    <form id={formId} onSubmit={(e) => { void handleSubmit(onSubmit)(e); }} style={S.form}>
      {/* Center picker */}
      <div style={S.field}>
        <label htmlFor={centerSelectId} style={S.label}>
          {t('fields.center')}
          <span style={S.required}> *</span>
        </label>
        {centersQuery.isLoading ? (
          <p style={S.hint}>{t('loadingCenters')}</p>
        ) : centerOptions.length === 0 && !centersQuery.isLoading ? (
          <p style={S.hint}>{t('noCentersAvailable')}</p>
        ) : (
          <Controller
            name="centerId"
            control={control}
            render={({ field }) => (
              <Dropdown
                inputId={centerSelectId}
                value={field.value || null}
                options={centerOptions}
                onChange={(e) => field.onChange(e.value as string)}
                placeholder={t('fields.centerPlaceholder')}
                style={{ width: '100%' }}
                disabled={saving}
              />
            )}
          />
        )}
      </div>

      {/* Enrollment reason */}
      <div style={S.field}>
        <label htmlFor={reasonSelectId} style={S.label}>
          {t('fields.enrollmentReason')}
        </label>
        <Controller
          name="enrollmentReasonCode"
          control={control}
          render={({ field }) => (
            <Dropdown
              inputId={reasonSelectId}
              value={field.value}
              options={reasonOptions}
              onChange={(e) => field.onChange(e.value as string | null)}
              placeholder={t('fields.selectPlaceholder')}
              showClear
              style={{ width: '100%' }}
              disabled={saving || catalogLoading}
            />
          )}
        />
      </div>

      {/* Recommended by */}
      <div style={S.field}>
        <label htmlFor={recommendedById} style={S.label}>
          {t('fields.recommendedBy')}
        </label>
        <Controller
          name="recommendedBy"
          control={control}
          render={({ field }) => (
            <InputText
              id={recommendedById}
              value={field.value ?? ''}
              onChange={(e) => field.onChange(e.target.value)}
              placeholder={t('fields.recommendedByPlaceholder')}
              style={{ width: '100%' }}
              disabled={saving}
            />
          )}
        />
      </div>

      {/* Notes */}
      <div style={S.field}>
        <label htmlFor={notesId} style={S.label}>
          {t('fields.notes')}
        </label>
        <Controller
          name="notes"
          control={control}
          render={({ field }) => (
            <InputTextarea
              id={notesId}
              value={field.value ?? ''}
              onChange={(e) => field.onChange(e.target.value)}
              placeholder={t('fields.notesPlaceholder')}
              rows={3}
              style={{ width: '100%' }}
              disabled={saving}
              autoResize
            />
          )}
        />
      </div>

      {/* Server error */}
      {serverError && <p style={S.error}>{serverError}</p>}

      {/* Own submit button — only shown when the shell does NOT provide one (formId absent = full-page shell). */}
      {!formId && (
        <div style={S.actions}>
          <Button
            type="submit"
            label={saving ? t('saving') : t('submit')}
            icon="pi pi-plus"
            loading={saving}
            disabled={submitDisabled}
          />
        </div>
      )}
    </form>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 20, padding: '4px 0' },
  field: { display: 'flex', flexDirection: 'column', gap: 6 },
  label: { fontSize: 13, fontWeight: 600, color: 'var(--color-text)' },
  required: { color: 'var(--color-danger, #dc2626)' },
  hint: { margin: 0, fontSize: 13, color: 'var(--color-muted)' },
  error: { margin: 0, fontSize: 13, color: 'var(--color-danger, #dc2626)' },
  actions: { display: 'flex', justifyContent: 'flex-end', paddingTop: 8 },
};
