'use client';

// Form Engine — read-only response detail (REQUIREMENTS R14).
//
// Renders a submitted response's values against the form's resolved schema in
// the renderer's read-only `view` mode — no inline editing (corrections go
// through the amendment flow). The schema + catalogs are resolved by form id via
// TanStack Query; the response values are passed in by the browser row.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { Message } from 'primereact/message';
import { ProgressSpinner } from 'primereact/progressspinner';
import type { FormField } from '@ga10/shared';
import { Ga10FormsRenderer } from '@/components/forms';
import type { CatalogOption, FormValues } from '@/components/forms/types';
import { resolveForm } from '@/lib/api/form-engine';

function ResponseDetailBody({ formId, values }: { formId: string; values: FormValues }) {
  const t = useTranslations('formEngine.responses');
  const query = useQuery({
    queryKey: ['ga10form', 'resolve', formId],
    queryFn: () => resolveForm(formId),
  });

  if (query.isPending) {
    return (
      <div className="fe-responses-loading">
        <ProgressSpinner style={{ width: 28, height: 28 }} />
        <span className="ml-2 text-color-secondary">{t('loading')}</span>
      </div>
    );
  }
  if (query.isError || !query.data) {
    return <Message severity="error" text={t('detailError')} className="w-full" />;
  }
  return (
    <Ga10FormsRenderer
      fields={query.data.schema as FormField[]}
      values={values}
      mode="view"
      catalogs={query.data.catalogs as Record<string, CatalogOption[]>}
      onSubmit={() => {}}
    />
  );
}

export interface ResponseDetailButtonProps {
  formId: string;
  values: FormValues;
}

/** A "View" action that opens the read-only response detail in a dialog. */
export function ResponseDetailButton({ formId, values }: ResponseDetailButtonProps) {
  const t = useTranslations('formEngine.responses');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        text
        size="small"
        icon="pi pi-eye"
        label={t('view')}
        onClick={() => setOpen(true)}
      />
      <AppDialog
        header={t('detailTitle')}
        visible={open}
        onHide={() => setOpen(false)}
        modal
        dismissableMask
        className="fe-modal"
        contentClassName="fe-modal-content"
        style={{ width: 'min(640px, 92vw)' }}
      >
        <div className="fe-scope" style={{ padding: 16 }}>
          {open && <ResponseDetailBody formId={formId} values={values} />}
        </div>
      </AppDialog>
    </>
  );
}
