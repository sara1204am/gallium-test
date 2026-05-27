'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { Toast } from 'primereact/toast';

interface Assignment {
  id: string;
  assigneeEmail: string;
  assigneeName?: string | null;
  assignedBy?: string | null;
  createdAt: string;
}

interface Props {
  bugReportId: string;
  assignments?: Assignment[];
}

export default function BugReportAssignmentSection({ bugReportId, assignments }: Props) {
  const t = useTranslations('adminBugReports');
  const queryClient = useQueryClient();
  const toast = useRef<Toast>(null);

  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  const current = assignments?.[0];

  const handleAssign = useCallback(async () => {
    if (!email.trim()) return;
    setLoading(true);

    const csrf = document.cookie
      .split(';')
      .find((c) => c.trim().startsWith('zn45_csrf='))
      ?.split('=')[1];

    try {
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}/assign`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({
          assigneeEmail: email.trim(),
          assigneeName: name.trim() || undefined,
        }),
      });

      if (!res.ok) {
        throw new Error('Failed to assign');
      }

      toast.current?.show({
        severity: 'success',
        summary: t('assignment.success'),
        life: 3000,
      });

      setShowForm(false);
      setEmail('');
      setName('');
      queryClient.invalidateQueries({ queryKey: ['bugReport', bugReportId] });
    } catch {
      toast.current?.show({
        severity: 'error',
        summary: t('assignment.error'),
        life: 5000,
      });
    } finally {
      setLoading(false);
    }
  }, [email, name, bugReportId, queryClient, t]);

  if (current) {
    const assigneeLabel = current.assigneeName
      ? `${current.assigneeName} (${current.assigneeEmail})`
      : current.assigneeEmail;
    const date = new Date(current.createdAt).toLocaleDateString();

    return (
      <>
        <Toast ref={toast} />
        <div style={{ padding: 12, borderRadius: 8, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
          <div style={{ fontSize: 13 }}>
            {t('assignment.assignedTo', {
              name: current.assigneeName ?? current.assigneeEmail,
              email: current.assigneeEmail,
              date,
              assigner: current.assignedBy ?? 'Admin',
            })}
          </div>
          <Button
            label={t('assignment.reassign')}
            icon="pi pi-user-edit"
            size="small"
            text
            onClick={() => setShowForm(true)}
            style={{ marginTop: 8 }}
          />
        </div>
        {showForm && <AssignForm />}
      </>
    );
  }

  return (
    <>
      <Toast ref={toast} />
      <AssignForm />
    </>
  );

  function AssignForm() {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const validEmail = emailRegex.test(email.trim());

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <InputText
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t('assignment.emailPlaceholder')}
          type="email"
          style={{ width: '100%' }}
        />
        <InputText
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('assignment.namePlaceholder')}
          style={{ width: '100%' }}
        />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          {current && (
            <Button
              label="Cancelar"
              size="small"
              outlined
              onClick={() => {
                setShowForm(false);
                setEmail('');
                setName('');
              }}
            />
          )}
          <Button
            label={t('assignment.assign')}
            icon="pi pi-check"
            size="small"
            onClick={handleAssign}
            loading={loading}
            disabled={!validEmail}
          />
        </div>
      </div>
    );
  }
}
