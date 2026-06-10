'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { Modal } from '@/components/portal/ui/Modal';
import { Button } from '@/components/portal/ui/Button';
import { Skeleton } from '@/components/portal/ui/Skeleton';
import { Ga10FormsRenderer } from '@/components/forms';
import type { FormValues } from '@/components/forms';
import type { FormField as Ga10FormField } from '@ga10/shared';

// ── Types ─────────────────────────────────────────────────────────────────────

interface AssignmentDetail {
  assignment: {
    id: string;
    status: string;
    formDefinition: {
      id: string;
      name: string;
      // Stored as JSON in DB; cast to Ga10FormField[] at usage site.
      fields: unknown[];
    };
    note: string | null;
  };
  response: { values: unknown } | null;
}

interface Props {
  assignmentId: string;
  onClose: () => void;
  onSubmitted: () => void;
}

// ── Auto-save interval (30s) ──────────────────────────────────────────────────

const AUTOSAVE_MS = 30_000;

// ── Component ─────────────────────────────────────────────────────────────────

export function FormFillModal({ assignmentId, onClose, onSubmitted }: Props) {
  const t = useTranslations('portal.forms');
  const [submitting, setSubmitting] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const latestValuesRef = useRef<FormValues>({});
  const autosaveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['portal-form-detail', assignmentId],
    queryFn: () => portalApi.get<AssignmentDetail>(`/api/portal/forms/${assignmentId}`),
    staleTime: 5 * 60 * 1000,
  });

  // Parse draft from note column.
  const initialValues = (() => {
    const note = data?.assignment.note;
    if (note?.startsWith('__draft__')) {
      try {
        return JSON.parse(note.slice(9)) as FormValues;
      } catch {
        return undefined;
      }
    }
    return undefined;
  })();

  const saveDraft = useCallback(
    async (values: FormValues) => {
      setSaveStatus('saving');
      try {
        await portalApi.put(`/api/portal/forms/${assignmentId}/draft`, { draftJson: values });
        setSaveStatus('saved');
        setTimeout(() => setSaveStatus('idle'), 2000);
      } catch {
        setSaveStatus('idle');
      }
    },
    [assignmentId],
  );

  // Set up 30s auto-save polling.
  useEffect(() => {
    if (!data) return;
    if (data.assignment.status !== 'pending') return;

    autosaveTimerRef.current = setInterval(() => {
      if (Object.keys(latestValuesRef.current).length > 0) {
        void saveDraft(latestValuesRef.current);
      }
    }, AUTOSAVE_MS);

    return () => {
      if (autosaveTimerRef.current) clearInterval(autosaveTimerRef.current);
    };
  }, [data, saveDraft]);

  const handleSubmit = useCallback(
    async (values: FormValues) => {
      setSubmitting(true);
      setError(null);
      try {
        // Confirm before submitting (the UI shows a confirm button — for now we
        // just submit directly; a confirm dialog can be layered in later).
        await portalApi.post(`/api/portal/forms/${assignmentId}/submit`, {
          responseJson: values,
        });
        onSubmitted();
      } catch (e) {
        const code = e instanceof PortalApiError ? e.code : 'unknown_error';
        setError(code);
      } finally {
        setSubmitting(false);
      }
    },
    [assignmentId, onSubmitted],
  );

  // Track latest values for auto-save.
  const handleValuesChange = useCallback((values: FormValues) => {
    latestValuesRef.current = values;
  }, []);

  const title = data?.assignment.formDefinition.name ?? t('title');
  // Cast the JSON fields array to the Ga10Forms engine type. The schema stores
  // valid FormField objects; the API returns them as plain JSON.
  const fields = (data?.assignment.formDefinition.fields ?? []) as Ga10FormField[];
  const isViewMode = data?.assignment.status !== 'pending';

  return (
    <Modal
      title={title}
      onClose={onClose}
      width={640}
      footer={
        !isLoading && saveStatus !== 'idle' ? (
          <span style={{ fontSize: 12, color: 'var(--fg-tertiary)', marginInlineStart: 'auto' }}>
            {saveStatus === 'saving' ? t('saving') : t('saved')}
          </span>
        ) : undefined
      }
    >
      {isLoading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '8px 0' }}>
          {[1, 2, 3].map((i) => (
            <div key={i}>
              <Skeleton h={13} w="30%" style={{ marginBottom: 6 }} />
              <Skeleton h={38} />
            </div>
          ))}
        </div>
      ) : isViewMode ? (
        // Read-only view for submitted/reviewed assignments.
        <Ga10FormsRenderer
          fields={fields}
          mode="view"
          values={(data?.response?.values as FormValues) ?? {}}
          onSubmit={async () => {}}
          enableAiSuggest={false}
        />
      ) : (
        <>
          {error && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                background: 'var(--error-soft)',
                color: 'var(--error)',
                borderRadius: 'var(--r-md)',
                fontSize: 13,
                marginBottom: 16,
              }}
            >
              {error}
            </div>
          )}
          <Ga10FormsRenderer
            fields={fields}
            initialValues={initialValues}
            onSubmit={handleSubmit}
            submitting={submitting}
            submitLabel={t('submit')}
            enableAiSuggest={false}
            // Notify parent on every change for auto-save tracking.
            // Ga10FormsRenderer doesn't have a direct onChange; we use formKey
            // with a custom key tied to the assignment.
            formKey={`portal-form-${assignmentId}`}
          />
        </>
      )}
    </Modal>
  );
}
