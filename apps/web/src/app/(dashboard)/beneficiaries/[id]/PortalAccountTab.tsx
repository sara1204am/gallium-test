'use client';

// Staff-side "Portal Account" tab for the beneficiary detail page.
// Shows portal account status, invitation history, and management actions.
import { useEffect, useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { CreateAccountModal } from './CreateAccountModal';
import { InvitationModal } from './InvitationModal';

function getCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

interface InvitationRecord {
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  consumedAt: string | null;
  revokedAt: string | null;
  status: 'pending' | 'used' | 'expired' | 'revoked';
}

interface PortalAccountStatus {
  hasAccount: boolean;
  emailVerified: boolean | null;
  lastLoginAt: string | null;
  onboardingCompletedAt: string | null;
  lockedUntil: string | null;
  sessionVersion: number;
  invitations: InvitationRecord[];
}

export function PortalAccountTab({ beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('beneficiaries.portalAccount');

  const [status, setStatus] = useState<PortalAccountStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);

  const [locking, setLocking] = useState(false);

  const loadStatus = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/admin/beneficiaries/${beneficiaryId}/portal-account`, {
      credentials: 'include',
    })
      .then((r) => r.json() as Promise<PortalAccountStatus>)
      .then((d) => setStatus(d))
      .catch(() => setError('Failed to load portal account status.'))
      .finally(() => setLoading(false));
  }, [beneficiaryId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleLock = async () => {
    if (!status) return;
    setLocking(true);
    try {
      const method = isLocked ? 'PATCH' : 'DELETE';
      const res = await fetch(`/api/admin/beneficiaries/${beneficiaryId}/portal-account`, {
        method,
        credentials: 'include',
        headers: { 'x-csrf-token': getCsrf() },
      });
      if (!res.ok) throw new Error();
      loadStatus();
    } catch {
      setError(isLocked ? t('unlockError') : t('lockError'));
    } finally {
      setLocking(false);
    }
  };

  const handleResend = async (invEmail: string) => {
    const csrf = getCsrf();
    const res = await fetch(`/api/admin/beneficiaries/${beneficiaryId}/portal-invitation`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
      body: JSON.stringify({ email: invEmail }),
    });
    if (!res.ok) throw new Error();
    loadStatus();
  };

  const isLocked = Boolean(
    status?.lockedUntil && new Date(status.lockedUntil) > new Date(),
  );

  if (loading) {
    return <p style={styles.muted}>Loading…</p>;
  }

  if (error) {
    return <p style={styles.error}>{error}</p>;
  }

  if (!status) return null;

  return (
    <div style={styles.container}>
      {/* Status card */}
      <div style={styles.card}>
        <div style={styles.cardHeader}>
          <span style={{
            ...styles.badge,
            background: status.hasAccount ? '#dcfce7' : '#f3f4f6',
            color: status.hasAccount ? '#166534' : '#6b7280',
          }}>
            {status.hasAccount ? t('accountActive') : t('noAccount')}
          </span>
          {isLocked && (
            <span style={{ ...styles.badge, background: '#fef2f2', color: '#b91c1c' }}>
              {t('accountLocked')}
            </span>
          )}
        </div>

        <dl style={styles.grid}>
          <dt style={styles.dt}>{t('emailVerified')}</dt>
          <dd style={styles.dd}>{status.emailVerified ? t('yes') : t('no')}</dd>

          <dt style={styles.dt}>{t('lastLogin')}</dt>
          <dd style={styles.dd}>
            {status.lastLoginAt
              ? new Date(status.lastLoginAt).toLocaleString()
              : t('never')}
          </dd>

          <dt style={styles.dt}>{t('onboardingComplete')}</dt>
          <dd style={styles.dd}>{status.onboardingCompletedAt ? t('yes') : t('no')}</dd>
        </dl>

        <div style={styles.actions}>
          {!status.hasAccount && (
            <button
              type="button"
              style={styles.btn}
              onClick={() => setShowCreateModal(true)}
            >
              {t('createAccount')}
            </button>
          )}
          <button
            type="button"
            style={{ ...styles.btn, background: 'var(--color-secondary, #e5e7eb)', color: 'var(--color-fg, #111)' }}
            onClick={() => setShowInviteModal(true)}
          >
            {t('sendInvitation')}
          </button>
          {status.hasAccount && (
            <button
              type="button"
              disabled={locking}
              style={{
                ...styles.btn,
                background: isLocked ? '#dcfce7' : '#fef2f2',
                color: isLocked ? '#166534' : '#b91c1c',
              }}
              onClick={handleLock}
            >
              {locking
                ? isLocked ? t('unlocking') : t('locking')
                : isLocked ? t('unlockAccount') : t('lockAccount')}
            </button>
          )}
        </div>
      </div>

      {/* Invitation history */}
      <div style={styles.section}>
        <h3 style={styles.sectionTitle}>{t('invitationHistory')}</h3>
        {status.invitations.length === 0 ? (
          <p style={styles.muted}>{t('noInvitations')}</p>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Email</th>
                <th style={styles.th}>Date</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}></th>
              </tr>
            </thead>
            <tbody>
              {status.invitations.map((inv) => (
                <tr key={inv.id}>
                  <td style={styles.td}>{inv.email}</td>
                  <td style={styles.td}>
                    {new Date(inv.createdAt).toLocaleDateString()}
                  </td>
                  <td style={styles.td}>
                    <InvStatusBadge status={inv.status} t={t} />
                  </td>
                  <td style={styles.td}>
                    {inv.status === 'pending' || inv.status === 'expired' ? (
                      <button
                        type="button"
                        style={styles.smallBtn}
                        onClick={() => handleResend(inv.email)}
                      >
                        {t('resendInvitation')}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showCreateModal && (
        <CreateAccountModal
          beneficiaryId={beneficiaryId}
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            loadStatus();
          }}
        />
      )}

      {showInviteModal && (
        <InvitationModal
          beneficiaryId={beneficiaryId}
          onClose={() => setShowInviteModal(false)}
          onSuccess={() => {
            setShowInviteModal(false);
            loadStatus();
          }}
        />
      )}
    </div>
  );
}

function InvStatusBadge({
  status,
  t,
}: {
  status: 'pending' | 'used' | 'expired' | 'revoked';
  t: ReturnType<typeof useTranslations<'beneficiaries.portalAccount'>>;
}) {
  const fallback = { bg: '#f3f4f6', color: '#6b7280', label: t('invStatusExpired') };
  const map: Record<string, { bg: string; color: string; label: string }> = {
    pending: { bg: '#eff6ff', color: '#1d4ed8', label: t('invStatusPending') },
    used: { bg: '#dcfce7', color: '#166534', label: t('invStatusUsed') },
    expired: fallback,
    revoked: { bg: '#fef2f2', color: '#b91c1c', label: t('invStatusRevoked') },
  };
  const style = map[status] ?? fallback;
  return (
    <span style={{ ...badgeStyle, background: style.bg, color: style.color }}>
      {style.label}
    </span>
  );
}

const badgeStyle: React.CSSProperties = {
  display: 'inline-block',
  fontSize: 11,
  fontWeight: 600,
  padding: '2px 7px',
  borderRadius: 10,
};

const styles: Record<string, React.CSSProperties> = {
  container: { display: 'flex', flexDirection: 'column', gap: 24 },
  card: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 },
  cardHeader: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  badge: { display: 'inline-block', padding: '3px 10px', borderRadius: 12, fontSize: 13, fontWeight: 500 },
  grid: { display: 'grid', gridTemplateColumns: '160px 1fr', rowGap: 6, columnGap: 12, margin: 0 },
  dt: { fontSize: 12, color: 'var(--color-muted)', padding: '2px 0' },
  dd: { margin: 0, fontSize: 14 },
  actions: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  btn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '7px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  section: { display: 'flex', flexDirection: 'column', gap: 10 },
  sectionTitle: { margin: 0, fontSize: 15, fontWeight: 600 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: { textAlign: 'left', padding: '6px 10px', borderBottom: '1px solid var(--color-border)', fontSize: 12, color: 'var(--color-muted)', fontWeight: 500 },
  td: { padding: '8px 10px', borderBottom: '1px solid var(--color-border)', verticalAlign: 'middle' },
  smallBtn: { background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '3px 8px', fontSize: 12, cursor: 'pointer' },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
};
