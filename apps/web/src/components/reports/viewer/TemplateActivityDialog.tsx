'use client';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

interface ActivityRow {
  generatedReportId: string;
  createdAt: string;
  status: string;
  output: string;
  signerName: string;
  signatureStatus: string | null;
  signedAt: string | null;
  hasSignedFile: boolean;
}

interface Props {
  templateId: string;
  templateName: string;
  visible: boolean;
  onHide: () => void;
}

async function fetchActivity(id: string): Promise<ActivityRow[]> {
  const res = await fetch(`/api/reports/templates/${id}/activity`);
  if (!res.ok) return [];
  const data = (await res.json()) as { rows: ActivityRow[] };
  return data.rows ?? [];
}

// Read-only activity log for a template: each generated report with its signature
// status, newest first. Signed reports expose a download of the signed PDF.
export function TemplateActivityDialog({ templateId, templateName, visible, onHide }: Props) {
  const t = useTranslations('reports.templates.activity');
  // Signature status labels are shared with the signature-element strings.
  const td = useTranslations('reports.docuseal');

  const { data: rows, isLoading } = useQuery({
    queryKey: ['report-template-activity', templateId],
    queryFn: () => fetchActivity(templateId),
    enabled: visible,
  });

  // Signature status → label + color.
  const sigMeta: Record<string, { color: string; label: string }> = {
    pending: { color: 'var(--color-warning, #f59e0b)', label: td('statusPending') },
    signed: { color: 'var(--color-success, #16a34a)', label: td('statusSigned') },
    failed: { color: 'var(--color-danger, #dc2626)', label: td('statusFailed') },
    declined: { color: 'var(--color-danger, #dc2626)', label: td('statusDeclined') },
    expired: { color: 'var(--color-danger, #dc2626)', label: td('statusExpired') },
  };

  function downloadSigned(generatedReportId: string) {
    // Native signing overwrites the stored report file in place; the download
    // route streams the (signed) PDF directly as an attachment.
    window.open(`/api/reports/download/${generatedReportId}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <Dialog
      header={`${t('title')}: ${templateName}`}
      visible={visible}
      onHide={onHide}
      style={{ width: 720, maxWidth: '96vw' }}
      modal
    >
      {isLoading ? (
        <p className="text-sm text-[var(--color-muted)]"><i className="pi pi-spin pi-spinner mr-2" />{t('loading')}</p>
      ) : !rows || rows.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">{t('empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-[var(--color-muted)]">
              <th className="py-2 pr-4">{t('columns.date')}</th>
              <th className="py-2 pr-4">{t('columns.user')}</th>
              <th className="py-2 pr-4">{t('columns.status')}</th>
              <th className="py-2 pr-4">{t('columns.signature')}</th>
              <th className="py-2">{t('columns.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const meta = r.signatureStatus ? sigMeta[r.signatureStatus] : null;
              return (
                <tr key={r.generatedReportId} className="border-b">
                  <td className="py-2 pr-4 text-xs text-[var(--color-muted)]">{new Date(r.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-4 text-xs">{r.signerName}</td>
                  <td className="py-2 pr-4 text-xs">{r.status}</td>
                  <td className="py-2 pr-4 text-xs">
                    {meta ? (
                      <span style={{ color: meta.color }}>{meta.label}</span>
                    ) : (
                      <span className="text-[var(--color-faint)]">{td('statusNone')}</span>
                    )}
                  </td>
                  <td className="py-2">
                    {r.hasSignedFile && (
                      <Button
                        label={td('downloadSigned')}
                        icon="pi pi-download"
                        size="small"
                        text
                        onClick={() => downloadSigned(r.generatedReportId)}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Dialog>
  );
}
