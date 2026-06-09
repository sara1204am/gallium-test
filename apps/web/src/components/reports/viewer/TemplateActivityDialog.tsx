'use client';
import { useState } from 'react';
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
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { data: rows, isLoading } = useQuery({
    queryKey: ['report-template-activity', templateId],
    queryFn: () => fetchActivity(templateId),
    enabled: visible,
  });

  // Signature status → label + color.
  const sigMeta: Record<string, { color: string; label: string }> = {
    pending: { color: '#d97706', label: td('statusPending') },
    signed: { color: '#16a34a', label: td('statusSigned') },
    failed: { color: '#dc2626', label: td('statusFailed') },
    declined: { color: '#dc2626', label: td('statusDeclined') },
    expired: { color: '#dc2626', label: td('statusExpired') },
  };

  async function downloadSigned(generatedReportId: string) {
    setDownloadingId(generatedReportId);
    try {
      // Native signing overwrites the stored report file in place, so the signed
      // PDF is served by the normal report download route.
      const res = await fetch(`/api/reports/download/${generatedReportId}`);
      if (!res.ok) return;
      const data = (await res.json()) as { downloadUrl?: string };
      if (data.downloadUrl) window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setDownloadingId(null);
    }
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
        <p className="text-sm text-gray-500"><i className="pi pi-spin pi-spinner mr-2" />{t('loading')}</p>
      ) : !rows || rows.length === 0 ? (
        <p className="text-sm text-gray-500">{t('empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-gray-500">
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
                  <td className="py-2 pr-4 text-xs text-gray-600">{new Date(r.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-4 text-xs">{r.signerName}</td>
                  <td className="py-2 pr-4 text-xs">{r.status}</td>
                  <td className="py-2 pr-4 text-xs">
                    {meta ? (
                      <span style={{ color: meta.color }}>{meta.label}</span>
                    ) : (
                      <span className="text-gray-400">{td('statusNone')}</span>
                    )}
                  </td>
                  <td className="py-2">
                    {r.hasSignedFile && (
                      <Button
                        label={td('downloadSigned')}
                        icon="pi pi-download"
                        size="small"
                        text
                        loading={downloadingId === r.generatedReportId}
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
