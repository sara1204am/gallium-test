'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Avatar } from 'primereact/avatar';
import { InputTextarea } from 'primereact/inputtextarea';
import { Button } from 'primereact/button';

interface Comment {
  id: string;
  content: string;
  createdAt: string;
  user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
  } | null;
}

interface Props {
  bugReportId: string;
  comments: Comment[];
}

export default function BugReportCommentsSection({ bugReportId, comments }: Props) {
  const t = useTranslations('adminBugReports');
  const queryClient = useQueryClient();
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendComment = useCallback(async () => {
    const trimmed = content.trim();
    if (!trimmed || trimmed.length > 5000) return;

    setSending(true);
    setError(null);

    const csrf = document.cookie
      .split(';')
      .find((c) => c.trim().startsWith('zn45_csrf='))
      ?.split('=')[1];

    const optimistic: Comment = {
      id: `optimistic-${Date.now()}`,
      content: trimmed,
      createdAt: new Date().toISOString(),
      user: null,
    };

    try {
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}/comments`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({ content: trimmed }),
      });

      if (!res.ok) {
        throw new Error('Failed to send comment');
      }

      setContent('');
      queryClient.invalidateQueries({ queryKey: ['bugReport', bugReportId] });
    } catch {
      setError(t('comments.error'));
    } finally {
      setSending(false);
    }
  }, [content, bugReportId, queryClient, t]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {comments.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 32, color: 'var(--color-muted)' }}>
          {t('comments.empty')}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {comments.map((comment) => {
            const name = comment.user
              ? [comment.user.firstName, comment.user.lastName]
                  .filter(Boolean)
                  .join(' ') || comment.user.id
              : 'Usuario';
            const initials = name
              .split(' ')
              .map((n) => n[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();

            return (
              <div
                key={comment.id}
                style={{
                  display: 'flex',
                  gap: 10,
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <Avatar
                  label={initials}
                  size="normal"
                  shape="circle"
                  style={{
                    backgroundColor: 'var(--color-surface-hover)',
                    color: 'var(--color-fg)',
                    flexShrink: 0,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{name}</span>
                    <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
                      {new Date(comment.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {comment.content}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div
        style={{
          borderTop: '1px solid var(--color-border)',
          paddingTop: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {error && (
          <div
            style={{
              color: '#dc2626',
              fontSize: 12,
              background: '#fef2f2',
              padding: '6px 10px',
              borderRadius: 6,
            }}
          >
            {error}
          </div>
        )}
        <InputTextarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={t('comments.placeholder')}
          rows={3}
          maxLength={5000}
          autoResize
          style={{ width: '100%' }}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
            {t('comments.charCount', { count: content.length })}
          </span>
          <Button
            label={t('comments.send')}
            icon="pi pi-send"
            onClick={sendComment}
            loading={sending}
            disabled={!content.trim() || content.length > 5000}
            size="small"
          />
        </div>
      </div>
    </div>
  );
}
