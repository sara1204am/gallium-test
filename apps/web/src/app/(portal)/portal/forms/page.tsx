'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { portalApi } from '@/lib/api/portal-client';
import { Tabs } from '@/components/portal/ui/Tabs';
import { Card } from '@/components/portal/ui/Card';
import { Badge } from '@/components/portal/ui/Badge';
import { Button } from '@/components/portal/ui/Button';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { Skeleton } from '@/components/portal/ui/Skeleton';
import { FormFillModal } from './components/FormFillModal';

type AssignmentStatus = 'pending' | 'submitted' | 'reviewed';

interface FormDefinitionSummary {
  id: string;
  name: string;
  description: string | null;
}

interface Assignment {
  id: string;
  status: AssignmentStatus;
  assignedAt: string;
  dueAt: string | null;
  completedAt: string | null;
  formDefinition: FormDefinitionSummary;
}

const STATUS_BADGE_VARIANT: Record<AssignmentStatus, 'warning' | 'success' | 'info'> = {
  pending: 'warning',
  submitted: 'info',
  reviewed: 'success',
};

export default function PortalFormsPage() {
  const t = useTranslations('portal.forms');
  const [activeTab, setActiveTab] = useState<AssignmentStatus>('pending');
  const [fillingId, setFillingId] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['portal-forms', activeTab],
    queryFn: () => portalApi.get<{ items: Assignment[] }>('/api/portal/forms', { query: { status: activeTab } }),
  });

  const items = data?.items ?? [];

  const tabs = [
    { key: 'pending', label: t('pending') },
    { key: 'submitted', label: t('submitted') },
    { key: 'reviewed', label: t('reviewed') },
  ];

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '0 var(--pad-page) 40px' }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--fg-primary)', margin: '0 0 24px' }}>
        {t('title')}
      </h1>

      <Tabs
        tabs={tabs}
        active={activeTab}
        onChange={(k) => setActiveTab(k as AssignmentStatus)}
      />

      <div style={{ marginTop: 20 }}>
        {isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[1, 2, 3].map((i) => (
              <Card key={i} pad>
                <Skeleton h={20} w="60%" style={{ marginBottom: 8 }} />
                <Skeleton h={14} w="40%" />
              </Card>
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon="fileText" title={t('noForms')} />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {items.map((item) => (
              <AssignmentCard
                key={item.id}
                item={item}
                statusLabel={t(item.status)}
                dueDateLabel={(date: string) => t('dueDate', { date })}
                fillLabel={t('fillIn')}
                viewLabel={t('viewResponses')}
                onFillIn={() => setFillingId(item.id)}
              />
            ))}
          </div>
        )}
      </div>

      {fillingId && (
        <FormFillModal
          assignmentId={fillingId}
          onClose={() => setFillingId(null)}
          onSubmitted={() => { setFillingId(null); refetch(); }}
        />
      )}
    </div>
  );
}

// ── Assignment card ───────────────────────────────────────────────────────────

interface AssignmentCardProps {
  item: Assignment;
  statusLabel: string;
  dueDateLabel: (date: string) => string;
  fillLabel: string;
  viewLabel: string;
  onFillIn: () => void;
}

function AssignmentCard({
  item,
  statusLabel,
  dueDateLabel,
  fillLabel,
  viewLabel,
  onFillIn,
}: AssignmentCardProps) {
  const isPending = item.status === 'pending';

  return (
    <Card pad hover>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 4,
              flexWrap: 'wrap',
            }}
          >
            <span
              style={{
                fontSize: 15,
                fontWeight: 600,
                color: 'var(--fg-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {item.formDefinition.name}
            </span>
            <Badge variant={STATUS_BADGE_VARIANT[item.status]}>{statusLabel}</Badge>
          </div>

          {item.formDefinition.description && (
            <p
              style={{
                margin: '0 0 6px',
                fontSize: 13,
                color: 'var(--fg-secondary)',
                overflow: 'hidden',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
              }}
            >
              {item.formDefinition.description}
            </p>
          )}

          {item.dueAt && isPending && (
            <span style={{ fontSize: 12, color: 'var(--fg-tertiary)' }}>
              {dueDateLabel(new Date(item.dueAt).toLocaleDateString())}
            </span>
          )}
        </div>

        <Button
          variant={isPending ? 'primary' : 'secondary'}
          size="sm"
          onClick={isPending ? onFillIn : undefined}
          icon={isPending ? 'edit' : 'eye'}
          style={{ flexShrink: 0 }}
        >
          {isPending ? fillLabel : viewLabel}
        </Button>
      </div>
    </Card>
  );
}
