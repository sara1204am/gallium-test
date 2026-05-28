'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Tag } from 'primereact/tag';
import { TabView, TabPanel } from 'primereact/tabview';
import { Button } from 'primereact/button';
import { Message } from 'primereact/message';

interface UserCertRow {
  id: string;
  userId: string;
  serialNumber: string;
  validTo: string;
  status: string;
}

interface RevokedRow {
  id: string;
  serialNumber: string;
  revokedAt: string;
  reason: string;
}

interface AuditRow {
  id: string;
  userId: string;
  generatedReportId: string;
  documentHash: string;
  certificateSerial: string;
  signedAt: string;
  reason: string;
}

interface Props {
  pkiInitialized: boolean;
  rootCaStatus: string | null;
  userCerts: UserCertRow[];
  revokedCerts: RevokedRow[];
  auditLogs: AuditRow[];
}

export function PkiPanelClient({ pkiInitialized, rootCaStatus, userCerts, revokedCerts, auditLogs }: Props) {
  const t = useTranslations('reports.admin.pki');
  const [initLoading, setInitLoading] = useState(false);
  const [initDone, setInitDone] = useState(false);

  const handleInit = async () => {
    if (!confirm(t('initConfirm'))) return;
    setInitLoading(true);
    try {
      const csrf = document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('zn45_csrf='))?.split('=')[1];
      const res = await fetch('/api/reports/admin/pki/init', {
        method: 'POST',
        credentials: 'include',
        headers: csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {},
      });
      if (res.ok) setInitDone(true);
    } finally {
      setInitLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Status card */}
      <div className="p-5 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <i className="pi pi-shield text-2xl text-[var(--color-primary)]" />
          <div>
            <p className="font-semibold">{t('caStatus')}</p>
            <p className="text-sm text-[var(--color-muted)]">
              {rootCaStatus ? t('caStatusValue', { status: rootCaStatus }) : t('notInitialized')}
            </p>
          </div>
        </div>
        <Tag
          value={pkiInitialized ? t('active') : t('notInitialized')}
          severity={pkiInitialized ? 'success' : 'warning'}
        />
        {!pkiInitialized && !initDone && (
          <Button
            label={t('initBtn')}
            icon="pi pi-lock"
            severity="warning"
            loading={initLoading}
            onClick={handleInit}
            className="ml-4"
          />
        )}
        {initDone && <Message severity="success" text={t('initSuccess')} />}
      </div>

      {/* Tables */}
      <TabView>
        <TabPanel header={t('tabCerts')}>
          {userCerts.length === 0 ? (
            <p className="text-[var(--color-muted)] text-sm py-8 text-center">{t('emptyCerts')}</p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface)]">
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.userId')}</th>
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.serial')}</th>
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.validTo')}</th>
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.status')}</th>
                </tr>
              </thead>
              <tbody>
                {userCerts.map((c) => (
                  <tr key={c.id} className="border-b border-[var(--color-border)]">
                    <td className="px-4 py-3 font-mono text-xs">{c.userId}</td>
                    <td className="px-4 py-3 font-mono text-xs">{c.serialNumber}</td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">{new Date(c.validTo).toLocaleDateString()}</td>
                    <td className="px-4 py-3"><Tag value={c.status} severity={c.status === 'ACTIVE' ? 'success' : 'danger'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TabPanel>

        <TabPanel header={t('tabRevoked')}>
          {revokedCerts.length === 0 ? (
            <p className="text-[var(--color-muted)] text-sm py-8 text-center">{t('emptyRevoked')}</p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface)]">
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.serial')}</th>
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.revokedAt')}</th>
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.reason')}</th>
                </tr>
              </thead>
              <tbody>
                {revokedCerts.map((c) => (
                  <tr key={c.id} className="border-b border-[var(--color-border)]">
                    <td className="px-4 py-3 font-mono text-xs">{c.serialNumber}</td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">{new Date(c.revokedAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3">{c.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TabPanel>

        <TabPanel header={t('tabAudit')}>
          {auditLogs.length === 0 ? (
            <p className="text-[var(--color-muted)] text-sm py-8 text-center">{t('emptyAudit')}</p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface)]">
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.userId')}</th>
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.serial')}</th>
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.signedAt')}</th>
                  <th className="text-left px-4 py-3 font-semibold border-b border-[var(--color-border)]">{t('col.reason')}</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((l) => (
                  <tr key={l.id} className="border-b border-[var(--color-border)]">
                    <td className="px-4 py-3 font-mono text-xs">{l.userId}</td>
                    <td className="px-4 py-3 font-mono text-xs">{l.certificateSerial}</td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">{new Date(l.signedAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3">{l.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TabPanel>
      </TabView>
    </div>
  );
}
