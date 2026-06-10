'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { portalApi } from '@/lib/api/portal-client';
import { Card } from '@/components/portal/ui/Card';
import { Button } from '@/components/portal/ui/Button';
import { Badge } from '@/components/portal/ui/Badge';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { ChangePasswordModal } from './components/ChangePasswordModal';

interface Session {
  id: string;
  userAgent?: string;
  ip?: string;
  createdAt?: string;
}

export default function SecurityPage() {
  const t = useTranslations('portal.security');
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);

  const sessionsQuery = useQuery<{ sessions: Session[] }>({
    queryKey: ['portal', 'sessions'],
    queryFn: () => portalApi.get('/api/portal/security/sessions'),
    staleTime: 60 * 1000,
  });

  const sessions = sessionsQuery.data?.sessions ?? [];

  function handlePasswordChanged() {
    setShowChangePassword(false);
    setPasswordChanged(true);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 680 }}>
      {/* ── Password section ── */}
      <Card>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <h2 className="h-sec" style={{ fontSize: 16, marginBottom: 4 }}>
              {t('password')}
            </h2>
            {passwordChanged && (
              <p style={{ fontSize: 13, color: 'var(--success)', marginTop: 4 }}>
                Password updated successfully.
              </p>
            )}
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon="lock"
            onClick={() => {
              setPasswordChanged(false);
              setShowChangePassword(true);
            }}
          >
            {t('changePassword')}
          </Button>
        </div>
      </Card>

      {/* ── Active sessions ── */}
      <Card>
        <h2 className="h-sec" style={{ fontSize: 16, marginBottom: 16 }}>
          {t('sessions')}
        </h2>

        {sessions.length === 0 ? (
          <EmptyState
            icon="monitor"
            title="—"
            desc="Session management will be available in a future update."
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {sessions.map((session) => (
              <div
                key={session.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 0',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 500 }}>
                    {session.userAgent ?? 'Unknown device'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                    {session.ip ?? '—'}
                    {session.createdAt
                      ? ` · ${new Date(session.createdAt).toLocaleDateString()}`
                      : ''}
                  </div>
                </div>
                <Button
                  variant="danger-soft"
                  size="sm"
                  onClick={async () => {
                    await portalApi.del(`/api/portal/security/sessions/${session.id}`);
                    sessionsQuery.refetch();
                  }}
                >
                  {t('revokeSession')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* ── Passkeys ── */}
      <Card>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <h2 className="h-sec" style={{ fontSize: 16 }}>
            {t('passkeys')}
          </h2>
          <Badge variant="neutral">Phase 7</Badge>
        </div>
        <EmptyState
          icon="key"
          title={t('noPasskeys')}
          desc="Passkey management for the beneficiary portal will be available in a future update."
        />
      </Card>

      {/* ── Modal ── */}
      {showChangePassword && (
        <ChangePasswordModal
          onClose={() => setShowChangePassword(false)}
          onChanged={handlePasswordChanged}
        />
      )}
    </div>
  );
}
