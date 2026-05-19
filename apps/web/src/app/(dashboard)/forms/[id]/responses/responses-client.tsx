'use client';

import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import { getForm, listResponses, type FormDetail, type ResponseRow } from '@/lib/api/forms';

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
      const [f, r] = await Promise.all([getForm(id), listResponses(id, { limit: 100 })]);
      return { form: f, rows: r.items, total: r.total };
    },
  });

  if (error) {
    const msg = error instanceof ApiError && error.code === 'forbidden'
      ? t('forms.responses.errorForbidden')
      : error instanceof ApiError ? `Error: ${error.code}` : error.message;
    return <p style={styles.error}>{msg}</p>;
  }
  if (isLoading || !data) return <p style={styles.muted}>{t('forms.loading')}</p>;

  const { form, rows, total } = data;
  if (rows.length === 0) return <p style={styles.muted}>{t('forms.responses.empty')}</p>;

  const fieldNames = form.fields.map((f) => f.name);

  return (
    <>
      <p style={styles.muted}>{t('forms.responses.count', { count: total, name: form.name })}</p>
      <div style={styles.scroll}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>{t('forms.responses.colSubmitted')}</th>
              <th style={styles.th}>{t('forms.responses.colBy')}</th>
              {fieldNames.map((n) => (
                <th key={n} style={styles.th}>{n}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} style={styles.tr}>
                <td style={styles.td}>{new Date(r.submittedAt).toLocaleString()}</td>
                <td style={styles.td}>{r.userName ?? r.userEmail ?? r.id}</td>
                {fieldNames.map((n) => (
                  <td key={n} style={styles.td}>{renderValue(r.values[n])}</td>
                ))}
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
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

const styles: Record<string, React.CSSProperties> = {
  scroll: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: { textAlign: 'left', padding: '8px 10px', borderBottom: '1px solid var(--color-border)', color: 'var(--color-muted)', fontWeight: 500, whiteSpace: 'nowrap' },
  tr: { borderBottom: '1px solid var(--color-border)' },
  td: { padding: '8px 10px', verticalAlign: 'top' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
};
