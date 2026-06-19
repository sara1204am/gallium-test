'use client';

import { useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { Ga10FormsRenderer } from '@/components/forms';
import type { FormValues } from '@/components/forms';
import type { CatalogOption } from '@/components/forms/types';
import type { FormField } from '@ga10/shared';
import { resolveForm } from '@/lib/api/form-engine';
import {
  saveFormDraft,
  submitFormApproval,
} from '@/lib/api/beneficiary-detail';

interface FormFillModalProps {
  beneficiaryId: string;
  assignmentId: string;
  formDefinitionId: string;
  formName: string;
  /** Current approval-workflow status of the form response (null = not started). */
  formStatus: string | null;
  /** Whether this assignment requires an approver to sign off before completion. */
  approvalRequired: boolean;
  onClose: () => void;
  onSaved: () => void;
}

// Authenticated staff fill/edit of an assigned form. Loads the schema + catalogs
// + any existing answers via the Form-Engine resolver (prefilled from the latest
// response), renders Ga10FormsRenderer, and saves to the beneficiary-scoped
// response endpoint. Mirrors the portal FormFillModal pattern.
//
// Sub-project C additions:
//   • "Save draft" → saveFormDraft (persists values, stays at draft status).
//   • "Submit" → submitFormApproval (sends for approval if required; otherwise auto-approves).
//   • If formStatus === 'approved', the form is rendered READ-ONLY (mode='detail').
//   • If formStatus === 'rejected', the form is editable and re-submit is allowed.
export function FormFillModal({
  beneficiaryId,
  assignmentId,
  formDefinitionId,
  formName,
  formStatus,
  approvalRequired,
  onClose,
  onSaved,
}: FormFillModalProps) {
  const t = useTranslations('beneficiaries.forms');
  const toast = useToast();
  const [state, setState] = useState<
    | { phase: 'loading' }
    | { phase: 'error' }
    | { phase: 'ready'; fields: FormField[]; catalogs: Record<string, CatalogOption[]>; initialValues?: FormValues }
  >({ phase: 'loading' });
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  // When the form is approved, render it as read-only.
  const isReadOnly = formStatus === 'approved';

  useEffect(() => {
    let cancelled = false;
    // Use the assignment as the record so the resolver finds the saved
    // form_response (stored with recordModel='beneficiary_form_assignment',
    // recordId=assignmentId). This pre-fills draft / pending_approval /
    // rejected responses when the modal is (re-)opened — fixes Finding 1.
    resolveForm(formDefinitionId, { recordModel: 'beneficiary_form_assignment', recordId: assignmentId })
      .then((p) => {
        if (cancelled) return;
        setState({
          phase: 'ready',
          fields: p.schema,
          catalogs: p.catalogs as unknown as Record<string, CatalogOption[]>,
          initialValues: (p.initialValues as FormValues | null) ?? undefined,
        });
      })
      .catch(() => { if (!cancelled) setState({ phase: 'error' }); });
    return () => { cancelled = true; };
  }, [formDefinitionId, assignmentId]);

  const onSaveDraft = async (values: FormValues) => {
    setSavingDraft(true);
    try {
      await saveFormDraft(beneficiaryId, assignmentId, values);
      toast.success(t('draftSaved'));
      // Refresh the FormsTab list so the "Draft" status badge appears without a
      // full page reload — fixes Finding 2.
      onSaved();
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSavingDraft(false);
    }
  };

  const onSubmit = async (values: FormValues) => {
    setSubmitting(true);
    try {
      const result = await submitFormApproval(beneficiaryId, assignmentId, values);
      const sentForApproval = approvalRequired && result.formStatus === 'pending_approval';
      toast.success(sentForApproval ? t('sentForApproval') : t('saved'));
      onSaved();
      onClose();
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  // The footer for read-only mode (approved): just a Close button.
  const readOnlyFooter = (
    <div className="flex justify-end">
      <Button label={t('close')} severity="secondary" outlined onClick={onClose} />
    </div>
  );

  // Editable footer: "Save draft" + "Submit".
  // We use formId to let the footer buttons drive the RHF form externally.
  const FORM_ID = `form-fill-${assignmentId}`;

  const editableFooter = (
    <div className="flex items-center justify-end gap-2">
      <Button
        type="button"
        label={t('saveDraft')}
        icon="pi pi-save"
        severity="secondary"
        outlined
        loading={savingDraft}
        disabled={submitting || state.phase !== 'ready'}
        // The renderer emits live values via onChange; we read the latest
        // snapshot here without needing to submit/validate the RHF form.
        onClick={() => void saveDraftFromRef()}
      />
      <Button
        type="submit"
        form={FORM_ID}
        label={approvalRequired ? t('submitForApproval') : t('save')}
        icon="pi pi-send"
        loading={submitting}
        disabled={savingDraft || state.phase !== 'ready'}
      />
    </div>
  );

  // Keep the latest form values in a ref so the "Save draft" button can read
  // them without needing to submit the form.
  const [latestValues, setLatestValues] = useState<FormValues>({});

  const saveDraftFromRef = async () => {
    await onSaveDraft(latestValues);
  };

  return (
    <Dialog
      visible
      onHide={onClose}
      header={
        <span>
          {formName || t('fillTitle')}
          {isReadOnly && (
            <span className="ml-2 inline-flex h-5 items-center rounded-full bg-emerald-100 px-2 text-[11px] font-semibold text-emerald-700">
              {t('approval.status.approved')}
            </span>
          )}
          {formStatus === 'rejected' && (
            <span className="ml-2 inline-flex h-5 items-center rounded-full bg-red-100 px-2 text-[11px] font-semibold text-red-700">
              {t('approval.status.rejected')}
            </span>
          )}
          {formStatus === 'pending_approval' && (
            <span className="ml-2 inline-flex h-5 items-center rounded-full bg-amber-100 px-2 text-[11px] font-semibold text-amber-700">
              {t('approval.status.pending_approval')}
            </span>
          )}
        </span>
      }
      style={{ width: '46rem' }}
      breakpoints={{ '960px': '92vw' }}
      footer={isReadOnly ? readOnlyFooter : editableFooter}
    >
      {state.phase === 'loading' && <p className="py-6 text-sm text-[var(--color-muted)]">{t('loading')}</p>}
      {state.phase === 'error' && <p className="py-6 text-sm text-[var(--color-danger)]">{t('loadFailed')}</p>}
      {state.phase === 'ready' && isReadOnly && (
        <Ga10FormsRenderer
          fields={state.fields}
          catalogs={state.catalogs}
          initialValues={state.initialValues}
          onSubmit={async () => { /* no-op in read-only mode */ }}
          submitting={false}
          submitLabel={t('save')}
          enableAiSuggest={false}
          mode="view"
          values={state.initialValues ?? {}}
        />
      )}
      {state.phase === 'ready' && !isReadOnly && (
        <Ga10FormsRenderer
          fields={state.fields}
          catalogs={state.catalogs}
          initialValues={state.initialValues}
          onSubmit={onSubmit}
          submitting={submitting}
          submitLabel={approvalRequired ? t('submitForApproval') : t('save')}
          enableAiSuggest={false}
          formId={FORM_ID}
          onChange={(values) => setLatestValues(values)}
        />
      )}
    </Dialog>
  );
}
