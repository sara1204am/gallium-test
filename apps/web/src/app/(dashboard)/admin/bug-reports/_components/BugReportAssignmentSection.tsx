'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { Message } from 'primereact/message';
import { getCsrfToken } from '@/lib/api/client';

interface AssignmentRow {
  assigneeEmail: string;
  assigneeName: string | null;
  assignedAt: string;
}

interface BugReportAssignmentSectionProps {
  bugReportId: string;
  initial: AssignmentRow | null;
  onAssigned?: (assignment: AssignmentRow) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function BugReportAssignmentSection({ bugReportId, initial, onAssigned }: BugReportAssignmentSectionProps) {
  const t = useTranslations('adminBugReports.assignment');
  const [assignment, setAssignment] = useState<AssignmentRow | null>(initial);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(!initial);

  const submit = async () => {
    if (!EMAIL_RE.test(email)) {
      setError('error');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}/assign`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ assigneeEmail: email, assigneeName: name || undefined }),
      });
      if (!res.ok) throw new Error('http');
      const body = (await res.json()) as AssignmentRow;
      setAssignment(body);
      setEditing(false);
      setEmail('');
      setName('');
      onAssigned?.(body);
    } catch {
      setError(t('error'));
    } finally {
      setSubmitting(false);
    }
  };

  if (assignment && !editing) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm">
          {t('assignedTo', {
            name: assignment.assigneeName ?? assignment.assigneeEmail,
            email: assignment.assigneeEmail,
            date: new Date(assignment.assignedAt).toLocaleDateString(),
            assigner: '—',
          })}
        </p>
        <Button label={t('reassign')} size="small" severity="secondary" onClick={() => setEditing(true)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-medium">{t('emailLabel')}</label>
      <InputText
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder={t('emailPlaceholder')}
      />
      <label className="text-sm font-medium">{t('nameLabel')}</label>
      <InputText value={name} onChange={(e) => setName(e.target.value)} />
      {error && <Message severity="error" text={error} />}
      <Button
        label={t('assignButton')}
        icon="pi pi-user-plus"
        onClick={submit}
        loading={submitting}
        disabled={submitting || !email}
      />
    </div>
  );
}
