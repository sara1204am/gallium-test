'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { portalApi } from '@/lib/api/portal-client';
import { Card } from '@/components/portal/ui/Card';
import { Button } from '@/components/portal/ui/Button';
import { Icon } from '@/components/portal/ui/Icon';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { Skeleton } from '@/components/portal/ui/Skeleton';
import { Select } from '@/components/portal/ui/Select';
import { Segmented } from '@/components/portal/ui/Segmented';
import { UploadModal } from './components/UploadModal';
import { DocumentDrawer } from './components/DocumentDrawer';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PortalDocument {
  id: string;
  name: string;
  categoryCt: string | null;
  fileName: string;
  filePath: string;
  fileSize: number | null;
  fileMime: string | null;
  createdAt: string | null;
}

interface ListResponse {
  items: PortalDocument[];
  total: number;
  page: number;
  limit: number;
}

// ── Category list (hardcoded per spec — 5 values from DOCUMENT_CATEGORY) ─────

const CATEGORIES = ['identity', 'housing', 'financial', 'health', 'other'] as const;
type DocumentCategory = typeof CATEGORIES[number];

// ── Mime icon mapping ─────────────────────────────────────────────────────────

function mimeIcon(mime: string | null): string {
  if (!mime) return 'file';
  if (mime === 'application/pdf') return 'fileText';
  if (mime.startsWith('image/')) return 'image';
  return 'file';
}

function formatBytes(bytes: number | null): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function PortalDocumentsPage() {
  const t = useTranslations('portal.documents');
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<PortalDocument | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['portal-documents', categoryFilter],
    queryFn: () =>
      portalApi.get<ListResponse>('/api/portal/documents', {
        query: { category: categoryFilter || undefined },
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => portalApi.del(`/api/portal/documents/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['portal-documents'] });
      setSelectedDoc(null);
    },
  });

  const items = data?.items ?? [];

  const viewOptions = [
    { value: 'list', label: <Icon name="listIcon" size={16} /> },
    { value: 'grid', label: <Icon name="grid" size={16} /> },
  ] as const;

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '0 var(--pad-page) 40px' }}>
      {/* Header row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 24,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--fg-primary)', margin: 0 }}>
          {t('title')}
        </h1>
        <Button icon="upload" variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
          {t('upload')}
        </Button>
      </div>

      {/* Filter row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          marginBottom: 20,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ minWidth: 180 }}>
          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label={t('category')}
          >
            <option value="">{t('category')}</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t(`categories.${cat}`)}
              </option>
            ))}
          </Select>
        </div>
        <div style={{ marginInlineStart: 'auto' }}>
          <Segmented
            options={[
              { value: 'list', label: <Icon name="listIcon" size={16} /> },
              { value: 'grid', label: <Icon name="grid" size={16} /> },
            ]}
            value={viewMode}
            onChange={(v) => setViewMode(v as 'grid' | 'list')}
          />
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <DocumentSkeleton viewMode={viewMode} />
      ) : items.length === 0 ? (
        <EmptyState
          icon="folder"
          title={t('empty')}
          action={
            <Button variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
              {t('upload')}
            </Button>
          }
        />
      ) : viewMode === 'grid' ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
            gap: 16,
          }}
        >
          {items.map((doc) => (
            <DocumentGridCard
              key={doc.id}
              doc={doc}
              catLabel={doc.categoryCt ? t(`categories.${doc.categoryCt as DocumentCategory}`) : ''}
              onClick={() => setSelectedDoc(doc)}
            />
          ))}
        </div>
      ) : (
        <DocumentTable
          items={items}
          t={t}
          onRowClick={(doc) => setSelectedDoc(doc)}
        />
      )}

      {/* Upload modal */}
      {uploadOpen && (
        <UploadModal
          onClose={() => setUploadOpen(false)}
          onUploaded={() => {
            setUploadOpen(false);
            void queryClient.invalidateQueries({ queryKey: ['portal-documents'] });
          }}
        />
      )}

      {/* Document drawer */}
      {selectedDoc && (
        <DocumentDrawer
          doc={selectedDoc}
          catLabel={
            selectedDoc.categoryCt
              ? t(`categories.${selectedDoc.categoryCt as DocumentCategory}`)
              : ''
          }
          deleteLabel={t('delete')}
          deleteConfirmLabel={t('deleteConfirm')}
          onClose={() => setSelectedDoc(null)}
          onDelete={() => deleteMutation.mutate(selectedDoc.id)}
          deleting={deleteMutation.isPending}
        />
      )}
    </div>
  );
}

// ── Grid card ─────────────────────────────────────────────────────────────────

function DocumentGridCard({
  doc,
  catLabel,
  onClick,
}: {
  doc: PortalDocument;
  catLabel: string;
  onClick: () => void;
}) {
  return (
    <Card pad hover onClick={onClick} style={{ cursor: 'pointer' }}>
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 'var(--r-md)',
          background: 'var(--primary-soft)',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--primary)',
          marginBottom: 12,
        }}
      >
        <Icon name={mimeIcon(doc.fileMime)} size={22} />
      </div>
      <div
        style={{
          fontSize: 14,
          fontWeight: 600,
          color: 'var(--fg-primary)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          marginBottom: 4,
        }}
      >
        {doc.name}
      </div>
      {catLabel && (
        <div style={{ fontSize: 12, color: 'var(--fg-tertiary)' }}>{catLabel}</div>
      )}
      <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 4 }}>
        {formatBytes(doc.fileSize)}
      </div>
    </Card>
  );
}

// ── List table ────────────────────────────────────────────────────────────────

function DocumentTable({
  items,
  t,
  onRowClick,
}: {
  items: PortalDocument[];
  t: ReturnType<typeof useTranslations<'portal.documents'>>;
  onRowClick: (doc: PortalDocument) => void;
}) {
  return (
    <div
      style={{
        borderRadius: 'var(--r-lg)',
        border: '1px solid var(--border)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '2fr 1fr 1fr 1fr',
          gap: 12,
          padding: '10px 16px',
          background: 'var(--surface-raised)',
          borderBottom: '1px solid var(--border)',
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--fg-tertiary)',
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        }}
      >
        <span>{t('name')}</span>
        <span>{t('category')}</span>
        <span>{t('size')}</span>
        <span>{t('date')}</span>
      </div>
      {items.map((doc) => (
        <div
          key={doc.id}
          onClick={() => onRowClick(doc)}
          style={{
            display: 'grid',
            gridTemplateColumns: '2fr 1fr 1fr 1fr',
            gap: 12,
            padding: '12px 16px',
            borderBottom: '1px solid var(--border)',
            alignItems: 'center',
            cursor: 'pointer',
            transition: 'background 120ms',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLDivElement).style.background = 'var(--surface-raised)';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLDivElement).style.background = '';
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <Icon name={mimeIcon(doc.fileMime)} size={16} color="var(--fg-tertiary)" />
            <span
              style={{
                fontSize: 14,
                color: 'var(--fg-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {doc.name}
            </span>
          </div>
          <span style={{ fontSize: 13, color: 'var(--fg-secondary)' }}>
            {doc.categoryCt ?? '—'}
          </span>
          <span style={{ fontSize: 13, color: 'var(--fg-secondary)' }}>
            {formatBytes(doc.fileSize)}
          </span>
          <span style={{ fontSize: 13, color: 'var(--fg-secondary)' }}>
            {doc.createdAt ? new Date(doc.createdAt).toLocaleDateString() : '—'}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function DocumentSkeleton({ viewMode }: { viewMode: 'grid' | 'list' }) {
  if (viewMode === 'grid') {
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: 16,
        }}
      >
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Card key={i} pad>
            <Skeleton h={40} w={40} r={8} style={{ marginBottom: 12 }} />
            <Skeleton h={16} w="70%" style={{ marginBottom: 6 }} />
            <Skeleton h={12} w="40%" />
          </Card>
        ))}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {[1, 2, 3].map((i) => (
        <Card key={i} pad>
          <Skeleton h={18} />
        </Card>
      ))}
    </div>
  );
}
