'use client';

// AUTH-005: "Active sessions" browser for /admin/logs.
// Client-side: TanStack Query for list + revoke mutation, DataBrowser for
// the table, AppDialog for the confirm step.
import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { ApiError } from '@/lib/api/auth';
import {
  useRevokeSession,
  useSessionLog,
  type SessionRow,
} from '@/lib/api/admin-logs';
import type { DataParams, DataPage } from '@/components/DataBrowser/types';
import { SESSION_LOG_COLUMNS } from './_browser-schema';
import { LogBrowser } from './LogBrowser';
import { LogDetailModal } from './LogDetailModal';

function buildQuery(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') q.set(k, String(v));
  }
  return q.toString();
}

export function SessionsBrowser({ sourceLabel }: { sourceLabel: string }) {
  const t = useTranslations('adminLogs.sessions');
  const [confirmRow, setConfirmRow] = useState<SessionRow | null>(null);
  const [revokeReason, setRevokeReason] = useState('admin_revoked');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<SessionRow>> => {
      const qs = buildQuery({
        cursor: params.cursor,
        limit: params.limit,
        kind: params.filters.kind as 'STAFF' | 'PORTAL' | undefined,
        userId: params.filters.userId as string | undefined,
        beneficiaryId: params.filters.beneficiaryId as string | undefined,
      });
      const res = await fetch(`/api/admin/logs/sessions?${qs}`, { credentials: 'include' });
      const text = await res.text();
      let body: unknown = null;
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
      if (!res.ok) {
        const err = (body as { error?: { code?: string } } | null)?.error;
        throw new ApiError(res.status, err?.code ?? 'http_error');
      }
      const data = body as { rows: SessionRow[]; nextCursor: string | null };
      return { rows: data.rows, nextCursor: data.nextCursor ?? undefined };
    },
    [],
  );

  const revoke = useRevokeSession();

  const handleConfirm = async () => {
    if (!confirmRow) return;
    setErrorMsg(null);
    try {
      await revoke.mutateAsync({ familyId: confirmRow.familyId, reason: revokeReason });
      setConfirmRow(null);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.code : 'error');
    }
  };

  return (
    <>
      <LogBrowser<SessionRow>
        moduleId="active-sessions"
        columns={SESSION_LOG_COLUMNS}
        fetchData={fetchData}
        exportFilename="active-sessions"
        sourceLabel={sourceLabel}
        rowActions={[
          {
            label: t('actions.revoke'),
            danger: true,
            onClick: (row) => {
              setErrorMsg(null);
              setRevokeReason('admin_revoked');
              setConfirmRow(row);
            },
          },
        ]}
        renderDetail={(row, onClose) => (
          <LogDetailModal
            row={row}
            title={sourceLabel}
            onClose={onClose}
            actions={
              row.revokedAt ? null : (
                <button
                  type="button"
                  style={btnDanger}
                  onClick={() => {
                    setErrorMsg(null);
                    setRevokeReason('admin_revoked');
                    setConfirmRow(row);
                    onClose();
                  }}
                >
                  {t('actions.revoke')}
                </button>
              )
            }
          />
        )}
      />

      <AppDialog
        visible={confirmRow !== null}
        onHide={() => {
          setConfirmRow(null);
          setErrorMsg(null);
        }}
        header={t('confirm.title')}
        style={{ width: 420 }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
            {t('confirm.body', { familyId: confirmRow?.familyId?.slice(0, 12) ?? '' })}
          </p>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
            <span style={{ color: 'var(--color-muted)' }}>{t('confirm.reason')}</span>
            <input
              type="text"
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              maxLength={50}
              style={{
                padding: '6px 8px',
                border: '1px solid var(--color-border)',
                borderRadius: 4,
                fontSize: 13,
              }}
            />
          </label>
          {errorMsg ? (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--color-danger, #b91c1c)' }}>
              {errorMsg}
            </p>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                setConfirmRow(null);
                setErrorMsg(null);
              }}
              style={btnSecondary}
            >
              {t('confirm.cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={revoke.isPending}
              style={btnDanger}
            >
              {revoke.isPending ? t('confirm.revoking') : t('confirm.confirm')}
            </button>
          </div>
        </div>
      </AppDialog>
    </>
  );
}

// Reference so the no-unused-vars lint stays quiet while the row is still
// useful for the upcoming "show all active users with sessions" widget.
void useSessionLog;

const btnSecondary: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid var(--color-border)',
  borderRadius: 4,
  padding: '6px 12px',
  fontSize: 13,
  cursor: 'pointer',
};

const btnDanger: React.CSSProperties = {
  background: '#b91c1c',
  color: '#fff',
  border: '1px solid #b91c1c',
  borderRadius: 4,
  padding: '6px 12px',
  fontSize: 13,
  cursor: 'pointer',
};
