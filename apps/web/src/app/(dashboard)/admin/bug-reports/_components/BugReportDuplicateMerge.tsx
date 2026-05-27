'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { Toast } from 'primereact/toast';
import { useQueryClient } from '@tanstack/react-query';

interface Props {
  bugReportId: string;
  onMerged: () => void;
}

export default function BugReportDuplicateMerge({ bugReportId, onMerged }: Props) {
  const t = useTranslations('adminBugReports');
  const queryClient = useQueryClient();
  const toast = useRef<Toast>(null);
  const [visible, setVisible] = useState(false);
  const [duplicateId, setDuplicateId] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleConfirm() {
    if (!duplicateId.trim()) return;
    setLoading(true);

    const csrf = document.cookie
      .split(';')
      .find((c) => c.trim().startsWith('zn45_csrf='))
      ?.split('=')[1];

    try {
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({ duplicateOf: duplicateId.trim() }),
      });

      if (!res.ok) {
        throw new Error('Failed');
      }

      toast.current?.show({
        severity: 'success',
        summary: t('duplicate.success'),
        life: 3000,
      });
      setVisible(false);
      setDuplicateId('');
      queryClient.invalidateQueries({ queryKey: ['bugReport', bugReportId] });
      onMerged();
    } catch {
      toast.current?.show({
        severity: 'error',
        summary: t('duplicate.error'),
        life: 5000,
      });
    } finally {
      setLoading(false);
    }
  }

  const footer = (
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
      <Button
        label="Cancelar"
        outlined
        onClick={() => setVisible(false)}
        disabled={loading}
      />
      <Button
        label={t('duplicate.confirm')}
        icon="pi pi-check"
        onClick={handleConfirm}
        loading={loading}
        disabled={!duplicateId.trim()}
      />
    </div>
  );

  return (
    <>
      <Toast ref={toast} />
      <Button
        label={t('duplicate.markDuplicate')}
        icon="pi pi-copy"
        size="small"
        text
        onClick={() => setVisible(true)}
      />
      <Dialog
        header={t('duplicate.title')}
        visible={visible}
        style={{ width: '440px' }}
        onHide={() => setVisible(false)}
        footer={footer}
        modal
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 8 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>
            {t('duplicate.instruction')}
          </p>
          <InputText
            value={duplicateId}
            onChange={(e) => setDuplicateId(e.target.value)}
            placeholder={t('duplicate.idPlaceholder')}
            style={{ width: '100%' }}
          />
        </div>
      </Dialog>
    </>
  );
}
