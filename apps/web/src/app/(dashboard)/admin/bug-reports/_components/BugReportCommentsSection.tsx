'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Avatar } from 'primereact/avatar';
import { Button } from 'primereact/button';
import { InputTextarea } from 'primereact/inputtextarea';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import { getCsrfToken } from '@/lib/api/client';

interface CommentRow {
  id: string;
  userId: string;
  content: string;
  createdAt: string;
  firstName: string | null;
  lastName: string | null;
}

interface BugReportCommentsSectionProps {
  bugReportId: string;
}

const COMMENT_MAX = 5000;

export function BugReportCommentsSection({ bugReportId }: BugReportCommentsSectionProps) {
  const t = useTranslations('adminBugReports.comments');
  const [comments, setComments] = useState<CommentRow[] | null>(null);
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    fetch(`/api/admin/bug-reports/${bugReportId}/comments`, { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error('fetch_failed');
        const body = (await r.json()) as { comments: CommentRow[] };
        setComments(body.comments);
      })
      .catch((e: Error) => setError(e.message));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bugReportId]);

  const submit = async () => {
    if (!content.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}/comments`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ content }),
      });
      if (!res.ok) throw new Error('http');
      setContent('');
      load();
    } catch {
      setError('error');
    } finally {
      setSubmitting(false);
    }
  };

  if (comments === null && !error) return <ProgressSpinner style={{ width: 32, height: 32 }} />;
  if (error) return <Message severity="error" text={error} />;

  return (
    <div className="flex flex-col gap-3">
      {comments && comments.length === 0 ? (
        <p className="text-sm text-color-secondary">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {comments?.map((c) => {
            const fullName = [c.firstName, c.lastName].filter(Boolean).join(' ') || 'User';
            const initial = (c.firstName?.[0] ?? c.lastName?.[0] ?? 'U').toUpperCase();
            return (
              <li key={c.id} className="flex gap-2 items-start">
                <Avatar label={initial} shape="circle" />
                <div className="flex-1">
                  <p className="text-sm font-medium">
                    {fullName} <span className="text-xs text-color-secondary font-normal">• {new Date(c.createdAt).toLocaleString()}</span>
                  </p>
                  <p className="text-sm whitespace-pre-wrap mt-1">{c.content}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-2 border-t border-surface-200 pt-3">
        <InputTextarea
          value={content}
          onChange={(e) => setContent(e.target.value.slice(0, COMMENT_MAX))}
          rows={3}
          placeholder={t('placeholder')}
        />
        <div className="flex items-center justify-between">
          <span className="text-xs text-color-secondary">
            {t('charCount', { current: content.length, max: COMMENT_MAX })}
          </span>
          <Button label={t('send')} icon="pi pi-send" onClick={submit} disabled={!content.trim() || submitting} loading={submitting} />
        </div>
      </div>
    </div>
  );
}
