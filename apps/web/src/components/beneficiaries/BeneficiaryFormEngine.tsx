// `<BeneficiaryFormEngine>` — the beneficiary create/edit body, rendered by the
// Form Engine (Ga10FormsRenderer) against the in-code `beneficiary_base` schema.
// Chrome-agnostic: hosted by the `@modal/(.)beneficiaries/…` interceptor (static
// footer via `formId`) and the full-page fallbacks. A custom onSubmit maps the
// field values to the beneficiary API (no form_response).
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { FormField } from '@ga10/shared';
import { Ga10Form } from '@/components/forms';
import type { FormValues } from '@/components/forms';
import type { CatalogOption } from '@/components/forms/types';
import {
  createBeneficiary,
  getBeneficiary,
  updateBeneficiary,
  type BeneficiaryCreateInput,
  type BeneficiaryUpdateInput,
} from '@/lib/api/beneficiary';
import { getDownload } from '@/lib/api/dms';
import { listOffices } from '@/lib/api/office';
import { listAssignableWorkers } from '@/lib/api/staff';
import { ApiError } from '@/lib/api/client';
import { useToast } from '@/context/ToastContext';
import { useBeneficiaryCatalogs } from './useBeneficiaryCatalogs';
import { BENEFICIARY_FORM_FIELDS } from './beneficiary-form-schema';

export interface BeneficiaryFormEngineProps {
  mode: 'create' | 'edit';
  id?: string;
  prefill?: Partial<FormValues>;
  onDone: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onSavingChange?: (saving: boolean) => void;
  formId?: string;
}

function strOrUndef(v: unknown): string | undefined {
  const s = v == null ? '' : String(v);
  return s.trim() ? s : undefined;
}

// The field names the form actually renders — a server error keyed by one of
// these can be shown on the field; anything else goes to a toast.
const FORM_FIELD_NAMES = new Set(
  BENEFICIARY_FORM_FIELDS.filter((f) => f.type !== 'section').map((f) => f.name),
);

export function BeneficiaryFormEngine({ mode, id, prefill, onDone, onDirtyChange, onSavingChange, formId }: BeneficiaryFormEngineProps) {
  const t = useTranslations('beneficiaries.form');
  const toast = useToast();
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [externalErrors, setExternalErrors] = useState<Record<string, string>>({});
  useEffect(() => { onSavingChange?.(saving); }, [saving, onSavingChange]);
  // The renderer doesn't surface dirty state; the modal close guard is a
  // follow-up. Mark not-dirty (in an effect — never setState during render).
  useEffect(() => { onDirtyChange?.(false); }, [onDirtyChange]);

  const { options: catOptions } = useBeneficiaryCatalogs();
  const officesQuery = useQuery({
    queryKey: ['offices-for-beneficiary-form'],
    queryFn: () => listOffices({ limit: 200 }),
    staleTime: 5 * 60 * 1000,
  });

  // Edit: load the row (+ a presigned photo url) for the initial values.
  const detailQuery = useQuery({
    queryKey: ['beneficiary-form-engine', id],
    enabled: mode === 'edit' && Boolean(id),
    queryFn: async () => {
      const row = await getBeneficiary(id as string);
      let photoUrl: string | undefined;
      if (row.profilePhotoDmsId) {
        photoUrl = (await getDownload(row.profilePhotoDmsId).catch(() => null))?.url;
      }
      return { row, photoUrl };
    },
  });

  // Track the office currently selected in the form so we can load its workers.
  // Seeded from the beneficiary's existing officeId in edit mode; updated live
  // via the form's onChange callback as the user picks a different office.
  const [selectedOfficeId, setSelectedOfficeId] = useState<string | undefined>(undefined);
  const workersQuery = useQuery({
    queryKey: ['assignable-workers', selectedOfficeId],
    queryFn: () => listAssignableWorkers(selectedOfficeId as string),
    enabled: Boolean(selectedOfficeId),
    staleTime: 5 * 60 * 1000,
  });

  // Seed selectedOfficeId once the edit record loads (or from create prefill).
  useEffect(() => {
    if (mode === 'edit' && detailQuery.data?.row.officeId) {
      setSelectedOfficeId(detailQuery.data.row.officeId);
    } else if (mode === 'create' && prefill?.officeId) {
      setSelectedOfficeId(String(prefill.officeId));
    }
  }, [mode, detailQuery.data, prefill]);

  // Live office observation: update selectedOfficeId as the user changes the
  // office select so the worker list refreshes reactively.
  const handleFormChange = useCallback((values: FormValues) => {
    const oid = values.officeId ? String(values.officeId) : undefined;
    if (oid !== selectedOfficeId) setSelectedOfficeId(oid);
  }, [selectedOfficeId]);

  // Password is required only on create — inject `required` for that mode.
  const fields: FormField[] = useMemo(
    () => (mode === 'create' ? BENEFICIARY_FORM_FIELDS.map((f) => (f.name === 'password' ? { ...f, required: true } : f)) : BENEFICIARY_FORM_FIELDS),
    [mode],
  );

  const catalogs = useMemo(() => {
    const office = (officesQuery.data?.rows ?? []).map((o) => ({ value: o.id, label: o.name || o.code }));
    const workers = (workersQuery.data ?? []).map((w) => ({ value: w.id, label: w.name }));
    return { ...catOptions, OFFICE: office, ASSIGNED_WORKER: workers } as unknown as Record<string, CatalogOption[]>;
  }, [catOptions, officesQuery.data, workersQuery.data]);

  const initialValues: FormValues | undefined = useMemo(() => {
    if (mode === 'create') return prefill ? { ...prefill } : undefined;
    const d = detailQuery.data;
    if (!d) return undefined;
    const r = d.row;
    return {
      firstName: r.firstName ?? '', lastName: r.lastName ?? '', email: r.email ?? '', username: r.username ?? '',
      password: '', status: r.status ?? 'active',
      genderCt: r.genderCt ?? '', gradeLevel: r.gradeLevel ?? '', cityCt: r.cityCt ?? '',
      maritalStatusCt: r.maritalStatusCt ?? '', educationLevelCt: r.educationLevelCt ?? '', addressCountryCt: r.addressCountryCt ?? '',
      teacherCt: r.teacherCt ?? '', birthDate: r.birthDate ? r.birthDate.slice(0, 10) : '', officeId: r.officeId ?? '',
      caseType: r.caseType ?? '', assignedWorkerId: r.assignedWorkerId ?? '',
      referralDate: r.referralDate ? r.referralDate.slice(0, 10) : '',
      riskLevelCt: r.riskLevelCt ?? '',
      profilePhoto: r.profilePhotoDmsId ? { dmsId: r.profilePhotoDmsId, url: d.photoUrl } : null,
    };
  }, [mode, prefill, detailQuery.data]);

  function handleError(e: unknown) {
    if (e instanceof ApiError) {
      // Conflicts map to their field.
      if (e.code === 'email_taken') { setExternalErrors({ email: t('errors.emailTaken') }); return; }
      if (e.code === 'username_taken') { setExternalErrors({ username: t('errors.usernameTaken') }); return; }
      // Structured validation: per-field errors land on the matching fields;
      // anything not tied to a visible field is summarised in a toast.
      if (e.code === 'invalid' && e.details && typeof e.details === 'object') {
        const d = e.details as { formErrors?: string[]; fieldErrors?: Record<string, string[]> };
        const fieldErrs: Record<string, string> = {};
        const toastLines = [...(d.formErrors ?? [])];
        for (const [k, msgs] of Object.entries(d.fieldErrors ?? {})) {
          const msg = msgs?.[0] ?? t('errors.invalid');
          if (FORM_FIELD_NAMES.has(k)) fieldErrs[k] = msg;
          else toastLines.push(`${k}: ${msg}`);
        }
        setExternalErrors(fieldErrs);
        if (toastLines.length > 0) toast.error(t('errors.invalid'), toastLines.join(' · '));
        else if (Object.keys(fieldErrs).length === 0) toast.error(t('errors.invalid'));
        return;
      }
      if (e.code === 'invalid') { toast.error(t('errors.invalid')); return; }
    }
    toast.error(t('errors.generic'));
  }

  const onSubmit = async (values: FormValues) => {
    setExternalErrors({});
    setSaving(true);
    try {
      const photo = values.profilePhoto as { dmsId?: string } | null | undefined;
      const base = {
        firstName: String(values.firstName ?? ''),
        lastName: String(values.lastName ?? ''),
        email: String(values.email ?? ''),
        username: String(values.username ?? ''),
        genderCt: strOrUndef(values.genderCt),
        gradeLevel: strOrUndef(values.gradeLevel),
        cityCt: strOrUndef(values.cityCt),
        teacherCt: strOrUndef(values.teacherCt),
        maritalStatusCt: strOrUndef(values.maritalStatusCt),
        educationLevelCt: strOrUndef(values.educationLevelCt),
        addressCountryCt: strOrUndef(values.addressCountryCt),
        birthDate: strOrUndef(values.birthDate),
        officeId: strOrUndef(values.officeId),
        caseType: strOrUndef(values.caseType),
        assignedWorkerId: strOrUndef(values.assignedWorkerId) ?? null,
        referralDate: strOrUndef(values.referralDate),
        riskLevelCt: strOrUndef(values.riskLevelCt),
        profilePhotoDmsId: photo?.dmsId,
      };
      if (mode === 'create') {
        const payload: BeneficiaryCreateInput = { ...base, password: String(values.password ?? '') };
        await createBeneficiary(payload);
      } else {
        const pwd = String(values.password ?? '').trim();
        const payload: BeneficiaryUpdateInput = {
          ...base,
          status: (values.status as 'active' | 'inactive') ?? 'active',
          ...(pwd ? { password: pwd } : {}),
        };
        await updateBeneficiary(id as string, payload);
      }
      toast.success(mode === 'create' ? t('createdToast') : t('updatedToast'));
      // Invalidate the beneficiary list so the DataBrowser refetches immediately
      // instead of serving stale TanStack Query cache for up to 30 s (the global
      // staleTime). Both modal and full-page paths call onDone() which navigates
      // back to the list; without this the list shows the pre-mutation snapshot.
      void qc.invalidateQueries({ queryKey: ['beneficiaries', 'list'] });
      // Let open detail surfaces (e.g. the History timeline) refresh themselves
      // even though the edit happened in a separate modal route.
      if (typeof window !== 'undefined' && mode === 'edit' && id) {
        window.dispatchEvent(new CustomEvent('ga10:beneficiary-updated', { detail: { id } }));
      }
      onDone();
    } catch (e) {
      handleError(e);
    } finally {
      setSaving(false);
    }
  };

  if (mode === 'edit' && detailQuery.isLoading) {
    return <p className="text-sm text-[var(--color-muted)]">{t('actions.saving')}</p>;
  }

  return (
    <Ga10Form
      schema={fields}
      catalogs={catalogs}
      initialValues={initialValues}
      onChange={handleFormChange}
      onSubmit={onSubmit}
      submitting={saving}
      submitLabel={mode === 'create' ? t('actions.create') : t('actions.save')}
      enableAiSuggest={false}
      domId={formId}
      externalErrors={externalErrors}
    />
  );
}
