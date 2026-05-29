'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { restoreVersion, retryVersionSync } from '@/lib/api/translations';
import { PublishDialog } from '../_components/modals/PublishDialog';
import { Btn, StatusTag } from '../_components/ui';
import { useTranslationsToast } from '../_hooks/useTranslationsToast';
import type { StatusTagValue } from '../_components/ui';

interface VersionRow {
  id: string;
  versionNumber: number;
  label: string | null;
  status: 'DRAFT' | 'PUBLISHED';
  publishedAt: string | null;
  publishedBy: string | null;
  keyCount: number;
  syncStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  syncError: string | null;
  createdAt: string;
}

export interface VersionsClientProps {
  initialVersions: VersionRow[];
  pendingDrafts: number;
}

export function VersionsClient({ initialVersions, pendingDrafts }: VersionsClientProps) {
  const router = useRouter();
  const toastRef = useTranslationsToast();
  const [publishOpen, setPublishOpen] = useState(false);

  const refresh = () => router.refresh();

  const onRestore = async (v: VersionRow) => {
    if (!window.confirm(`Restore v${v.versionNumber}? Each value will be reseeded as DRAFT.`)) return;
    try {
      await restoreVersion(v.id);
      toastRef.current?.show({ severity: 'success', summary: 'Restored', detail: `v${v.versionNumber} reseeded as DRAFT.`, life: 3000 });
      refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Restore failed', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
    }
  };

  const onRetry = async (v: VersionRow) => {
    try {
      await retryVersionSync(v.id);
      toastRef.current?.show({ severity: 'success', summary: 'Sync queued', detail: 'Retrying post-publish sync.', life: 3000 });
      refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: 'Retry failed', detail: e instanceof Error ? e.message : 'Unknown', life: 4000 });
    }
  };

  return (
    <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {pendingDrafts > 0 && (
        <div
          style={{
            background: 'var(--tm-publish-light)',
            border: '1px solid #fed7aa',
            borderRadius: 8,
            padding: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontWeight: 600, color: 'var(--tm-publish)', fontSize: 14 }}>Current draft</div>
            <div style={{ fontSize: 13, color: 'var(--tm-text-2)' }}>{pendingDrafts} pending change(s) ready to publish.</div>
          </div>
          <Btn variant="publish" icon="publish" onClick={() => setPublishOpen(true)}>
            Publish version
          </Btn>
        </div>
      )}

      <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', border: '1px solid var(--tm-border)', borderRadius: 8, overflow: 'hidden' }}>
        <thead style={{ background: '#fafbfd' }}>
          <tr>
            <Th>#</Th>
            <Th>Label</Th>
            <Th>Published</Th>
            <Th>By</Th>
            <Th>Keys</Th>
            <Th>Sync</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {initialVersions.length === 0 && (
            <tr>
              <td colSpan={7} style={{ padding: 24, textAlign: 'center', color: 'var(--tm-text-3)', fontSize: 13 }}>
                No versions yet.
              </td>
            </tr>
          )}
          {initialVersions.map((v) => (
            <tr key={v.id} style={{ borderTop: '1px solid var(--tm-border)' }}>
              <Td style={{ fontFamily: 'var(--tm-mono)' }}>v{v.versionNumber}</Td>
              <Td>{v.label ?? <span style={{ color: 'var(--tm-text-3)' }}>—</span>}</Td>
              <Td>{v.publishedAt ? new Date(v.publishedAt).toLocaleString() : '—'}</Td>
              <Td>{v.publishedBy ?? '—'}</Td>
              <Td>{v.keyCount}</Td>
              <Td>
                <StatusTag status={v.syncStatus as StatusTagValue} small />
                {v.syncError && (
                  <div style={{ fontSize: 11, color: 'var(--tm-danger)', marginTop: 4 }}>{v.syncError}</div>
                )}
              </Td>
              <Td>
                <div style={{ display: 'flex', gap: 6 }}>
                  <Btn variant="outline" size="sm" onClick={() => void onRestore(v)}>
                    Restore
                  </Btn>
                  {v.syncStatus === 'FAILED' && (
                    <Btn variant="outline" size="sm" onClick={() => void onRetry(v)}>
                      Retry sync
                    </Btn>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>

      <PublishDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onPublished={refresh}
      />
    </div>
  );
}

const Th = ({ children }: { children: React.ReactNode }) => (
  <th
    style={{
      textAlign: 'left',
      padding: '10px 12px',
      fontSize: 11,
      fontWeight: 600,
      color: 'var(--tm-text-3)',
      letterSpacing: '0.04em',
      textTransform: 'uppercase',
    }}
  >
    {children}
  </th>
);

const Td = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <td style={{ padding: '10px 12px', fontSize: 13, color: 'var(--tm-text)', verticalAlign: 'middle', ...style }}>{children}</td>
);
