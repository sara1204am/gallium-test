'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { portalApi } from '@/lib/api/portal-client';
import { Card } from '@/components/portal/ui/Card';
import { Button } from '@/components/portal/ui/Button';
import { Badge } from '@/components/portal/ui/Badge';
import { Drawer } from '@/components/portal/ui/Drawer';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { Skeleton } from '@/components/portal/ui/Skeleton';
import { Icon } from '@/components/portal/ui/Icon';

// ── Types ──────────────────────────────────────────────────────────────────────

export interface PortalCertificate {
  id: string;
  name: string;
  type: string;
  issuedBy: string | null;
  dmsId: string | null;
  issuedAt: string | null;
  createdAt: string;
}

interface ListResponse {
  items: PortalCertificate[];
  total: number;
  page: number;
  limit: number;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

type CertType = 'certificate' | 'letter' | 'constancy';

function certTypeBadgeVariant(type: string): 'primary' | 'info' | 'success' {
  switch (type) {
    case 'certificate': return 'primary';
    case 'letter': return 'info';
    case 'constancy': return 'success';
    default: return 'primary';
  }
}

function certTypeIcon(type: string): string {
  switch (type) {
    case 'certificate': return 'award';
    case 'letter': return 'mail';
    case 'constancy': return 'fileCheck';
    default: return 'file';
  }
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function PortalCertificatesPage() {
  const t = useTranslations('portal.certificates');
  const [selectedCert, setSelectedCert] = useState<PortalCertificate | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['portal-certificates'],
    queryFn: () => portalApi.get<ListResponse>('/api/portal/certificates'),
  });

  const items = data?.items ?? [];

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '0 var(--pad-page) 40px' }}>
      {/* Header */}
      <h1
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: 'var(--fg-primary)',
          margin: '0 0 24px',
        }}
      >
        {t('title')}
      </h1>

      {/* Content */}
      {isLoading ? (
        <CertificateSkeleton />
      ) : items.length === 0 ? (
        <EmptyState
          icon="award"
          title={t('empty')}
          desc={t('emptyMessage')}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {items.map((cert) => (
            <CertificateRow
              key={cert.id}
              cert={cert}
              typeLabel={t(`types.${cert.type as CertType}`)}
              statusLabel={cert.issuedAt ? t('issued') : t('pending')}
              downloadLabel={t('download')}
              onClick={() => setSelectedCert(cert)}
            />
          ))}
        </div>
      )}

      {/* Detail drawer */}
      {selectedCert && (
        <CertificateDrawer
          cert={selectedCert}
          typeLabel={t(`types.${selectedCert.type as CertType}`)}
          statusLabel={selectedCert.issuedAt ? t('issued') : t('pending')}
          downloadLabel={t('download')}
          onClose={() => setSelectedCert(null)}
        />
      )}
    </div>
  );
}

// ── CertificateRow ─────────────────────────────────────────────────────────────

function CertificateRow({
  cert,
  typeLabel,
  statusLabel,
  downloadLabel,
  onClick,
}: {
  cert: PortalCertificate;
  typeLabel: string;
  statusLabel: string;
  downloadLabel: string;
  onClick: () => void;
}) {
  return (
    <Card
      pad
      hover
      onClick={onClick}
      style={{
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: 16,
      }}
    >
      {/* Icon */}
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 'var(--r-md)',
          background: 'var(--primary-soft)',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--primary)',
          flexShrink: 0,
        }}
      >
        <Icon name={certTypeIcon(cert.type)} size={22} />
      </div>

      {/* Info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 15,
            fontWeight: 600,
            color: 'var(--fg-primary)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            marginBottom: 4,
          }}
        >
          {cert.name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Badge variant={certTypeBadgeVariant(cert.type)}>{typeLabel}</Badge>
          <Badge variant={cert.issuedAt ? 'success' : 'warning'} dot>
            {statusLabel}
          </Badge>
          {cert.issuedAt && (
            <span style={{ fontSize: 12, color: 'var(--fg-tertiary)' }}>
              {new Date(cert.issuedAt).toLocaleDateString()}
            </span>
          )}
        </div>
      </div>

      {/* Download button — only for issued certs */}
      {cert.issuedAt && (
        <Button
          variant="ghost"
          size="sm"
          icon="download"
          onClick={(e) => {
            e.stopPropagation();
            window.open(`/api/portal/certificates/${cert.id}`, '_blank', 'noopener,noreferrer');
          }}
        >
          {downloadLabel}
        </Button>
      )}
    </Card>
  );
}

// ── CertificateDrawer ──────────────────────────────────────────────────────────

function CertificateDrawer({
  cert,
  typeLabel,
  statusLabel,
  downloadLabel,
  onClose,
}: {
  cert: PortalCertificate;
  typeLabel: string;
  statusLabel: string;
  downloadLabel: string;
  onClose: () => void;
}) {
  return (
    <Drawer
      title={cert.name}
      onClose={onClose}
      footer={
        cert.issuedAt ? (
          <Button
            variant="primary"
            icon="download"
            onClick={() =>
              window.open(`/api/portal/certificates/${cert.id}`, '_blank', 'noopener,noreferrer')
            }
          >
            {downloadLabel}
          </Button>
        ) : undefined
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Badges */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Badge variant={certTypeBadgeVariant(cert.type)}>{typeLabel}</Badge>
          <Badge variant={cert.issuedAt ? 'success' : 'warning'} dot>
            {statusLabel}
          </Badge>
        </div>

        {/* Icon area */}
        <div
          style={{
            width: '100%',
            height: 120,
            borderRadius: 'var(--r-md)',
            background: 'var(--primary-soft)',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--primary)',
          }}
        >
          <Icon name={certTypeIcon(cert.type)} size={48} />
        </div>

        {/* Meta fields */}
        {cert.issuedBy && (
          <DetailRow icon="user" label={cert.issuedBy} />
        )}
        {cert.issuedAt && (
          <DetailRow icon="calendar" label={new Date(cert.issuedAt).toLocaleDateString()} />
        )}
      </div>
    </Drawer>
  );
}

function DetailRow({ icon, label }: { icon: string; label: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <Icon name={icon} size={15} color="var(--fg-tertiary)" />
      <span style={{ fontSize: 14, color: 'var(--fg-secondary)' }}>{label}</span>
    </div>
  );
}

// ── Skeleton ───────────────────────────────────────────────────────────────────

function CertificateSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {[1, 2, 3].map((i) => (
        <Card key={i} pad style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Skeleton w={44} h={44} r={8} />
          <div style={{ flex: 1 }}>
            <Skeleton h={16} w="60%" style={{ marginBottom: 8 }} />
            <Skeleton h={12} w="40%" />
          </div>
        </Card>
      ))}
    </div>
  );
}
