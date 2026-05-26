'use client';

// Browser print path. Renders the response in `print` mode inside a hidden
// container and triggers the browser print dialog via react-to-print. The
// server-side @react-pdf path (GET /api/form-engine/pdf/[responseId]) is the
// download route; this is the in-page "Print" button.
//
// `label` is supplied by the caller (already translated) so this component
// stays presentational.

import { useRef } from 'react';
import { useReactToPrint } from 'react-to-print';
import { Button } from 'primereact/button';
import type { FormField } from '@ga10/shared';
import { Ga10FormsRenderer } from '../Ga10FormsRenderer';
import type { CatalogOption, FormValues } from '../types';

interface PrintFormButtonProps {
  fields: FormField[];
  values: FormValues;
  catalogs?: Record<string, CatalogOption[]>;
  documentTitle?: string;
  label: string;
}

export function PrintFormButton({
  fields,
  values,
  catalogs,
  documentTitle = 'form-response',
  label,
}: PrintFormButtonProps) {
  const ref = useRef<HTMLDivElement>(null);
  const handlePrint = useReactToPrint({ contentRef: ref, documentTitle });

  return (
    <>
      <Button
        type="button"
        icon="pi pi-print"
        label={label}
        outlined
        size="small"
        onClick={() => handlePrint()}
      />
      <div style={{ display: 'none' }}>
        <div ref={ref} style={{ padding: 24 }}>
          <Ga10FormsRenderer
            fields={fields}
            mode="print"
            values={values}
            catalogs={catalogs}
            onSubmit={() => undefined}
          />
        </div>
      </div>
    </>
  );
}
