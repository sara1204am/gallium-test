'use client';

import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { Message } from 'primereact/message';
import { ApiError } from '@/lib/api/client';
import {
  getForm,
  listResponses,
  responsePdfUrl,
  type FormDetail,
  type ResponseRow,
} from '@/lib/api/forms';
import { PrintFormButton } from '@/components/forms/pdf/PrintFormButton';
import type { CatalogOption } from '@/components/forms';

interface FormWithResponses {
  form: FormDetail;
  rows: ResponseRow[];
  total: number;
}

export function ResponsesClient({ id }: { id: string }) {
  const t = useTranslations('dashboardPages');

  const { data, isLoading, error } = useQuery<FormWithResponses, Error>({
    queryKey: ['form-responses', id],
    queryFn: async () => {
      const [f, r] = await Promise.all([
        getForm(id),
        listResponses(id, { limit: 100 }),
      ]);
      return { form: f, rows: r.items, total: r.total };
    },
  });

  if (error) {
    const msg =
      error instanceof ApiError && error.code === 'forbidden'
        ? t('forms.responses.errorForbidden')
        : t('forms.responses.errorGeneric');
    return <Message severity="error" text={msg} style={{ inlineSize: '100%' }} />;
  }
  if (isLoading || !data) {
    return <p className="forms-rt-muted">{t('forms.responses.loading')}</p>;
  }

  const { form, rows, total } = data;
  if (rows.length === 0) {
    return (
      <div className="forms-rt-empty">
        <i className="pi pi-inbox" aria-hidden />
        <p>{t('forms.responses.empty')}</p>
      </div>
    );
  }

  // Display-only / non-data field types are skipped in the response table.
  const dataFields = form.fields.filter(
    (f) => f.type !== 'section' && f.type !== 'message',
  );

  return (
    <>
      <p className="forms-rt-muted">
        {t('forms.responses.count', { count: total, name: form.name })}
      </p>
      <div className="forms-rt-tablewrap">
        <table className="forms-rt-table">
          <thead>
            <tr>
              <th>{t('forms.responses.colSubmitted')}</th>
              <th>{t('forms.responses.colBy')}</th>
              {dataFields.map((f) => (
                <th key={f.name}>{f.label ?? f.name}</th>
              ))}
              <th>{t('forms.responses.colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.submittedAt).toLocaleString()}</td>
                <td>
                  {r.userName ??
                    r.userEmail ??
                    t('forms.responses.anonymous')}
                </td>
                {dataFields.map((f) => (
                  <td key={f.name}>{renderValue(r.values[f.name])}</td>
                ))}
                <td>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <a
                      href={responsePdfUrl(r.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Button
                        type="button"
                        icon="pi pi-file-pdf"
                        label={t('forms.responses.exportPdf')}
                        size="small"
                        outlined
                      />
                    </a>
                    <PrintFormButton
                      fields={form.fields}
                      values={r.values}
                      catalogs={undefined as Record<string, CatalogOption[]> | undefined}
                      documentTitle={`${form.slug}-${r.id.slice(0, 8)}`}
                      label={t('forms.responses.print')}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function renderValue(v: unknown): string {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (Array.isArray(v)) {
    return v
      .map((item) =>
        item && typeof item === 'object'
          ? String(
              (item as { label?: unknown }).label ??
                (item as { code?: unknown }).code ??
                JSON.stringify(item),
            )
          : String(item),
      )
      .join(', ');
  }
  if (typeof v === 'object') {
    const o = v as { label?: unknown; code?: unknown };
    return String(o.label ?? o.code ?? JSON.stringify(v));
  }
  return String(v);
}
