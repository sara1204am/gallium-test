'use client';

import { useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { Ga10FormsRenderer } from '@/components/forms';
import type { FormValues } from '@/components/forms';
import type { CatalogOption } from '@/components/forms/types';
import type { FormField } from '@ga10/shared';
import { resolveForm } from '@/lib/api/form-engine';
import { submitBeneficiaryFormResponse } from '@/lib/api/beneficiary-detail';

interface FormFillModalProps {
  beneficiaryId: string;
  assignmentId: string;
  formDefinitionId: string;
  formName: string;
  onClose: () => void;
  onSaved: () => void;
}

// Authenticated staff fill/edit of an assigned form. Loads the schema + catalogs
// + any existing answers via the Form-Engine resolver (prefilled from the latest
// response), renders Ga10FormsRenderer, and saves to the beneficiary-scoped
// response endpoint. Mirrors the portal FormFillModal pattern.
export function FormFillModal({ beneficiaryId, assignmentId, formDefinitionId, formName, onClose, onSaved }: FormFillModalProps) {
  const t = useTranslations('beneficiaries.forms');
  const toast = useToast();
  const [state, setState] = useState<
    | { phase: 'loading' }
    | { phase: 'error' }
    | { phase: 'ready'; fields: FormField[]; catalogs: Record<string, CatalogOption[]>; initialValues?: FormValues }
  >({ phase: 'loading' });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    resolveForm(formDefinitionId, { recordModel: 'beneficiary', recordId: beneficiaryId })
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
  }, [formDefinitionId, beneficiaryId]);

  const onSubmit = async (values: FormValues) => {
    setSubmitting(true);
    try {
      await submitBeneficiaryFormResponse(beneficiaryId, assignmentId, values);
      toast.success(t('saved'));
      onSaved();
      onClose();
    } catch {
      toast.error(t('saveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      visible
      onHide={onClose}
      header={formName || t('fillTitle')}
      style={{ width: '46rem' }}
      breakpoints={{ '960px': '92vw' }}
    >
      {state.phase === 'loading' && <p className="py-6 text-sm text-[var(--color-muted)]">{t('loading')}</p>}
      {state.phase === 'error' && <p className="py-6 text-sm text-[var(--color-danger)]">{t('loadFailed')}</p>}
      {state.phase === 'ready' && (
        <Ga10FormsRenderer
          fields={state.fields}
          catalogs={state.catalogs}
          initialValues={state.initialValues}
          onSubmit={onSubmit}
          submitting={submitting}
          submitLabel={t('save')}
          enableAiSuggest={false}
        />
      )}
    </Dialog>
  );
}
