'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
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

export interface LibraryItem {
  id: string;
  name: string;
  type: string;
  categoryCt: string | null;
  description: string | null;
  url: string | null;
  dmsId: string | null;
  visibility: string;
  publishedAt: string | null;
  createdAt: string;
  isFavorited: boolean;
}

interface ListResponse {
  items: LibraryItem[];
  total: number;
  page: number;
  limit: number;
}

// ── Constants ──────────────────────────────────────────────────────────────────

const ITEM_TYPES = ['pdf', 'link', 'video', 'image'] as const;
type ItemType = typeof ITEM_TYPES[number];

type FilterTab = 'all' | ItemType | 'favorites';

// ── Helpers ────────────────────────────────────────────────────────────────────

function typeIcon(type: string): string {
  switch (type) {
    case 'pdf': return 'fileText';
    case 'video': return 'play';
    case 'image': return 'image';
    case 'link': return 'link';
    default: return 'file';
  }
}

function typeBadgeVariant(type: string): 'neutral' | 'primary' | 'info' | 'warning' {
  switch (type) {
    case 'pdf': return 'warning';
    case 'video': return 'primary';
    case 'image': return 'info';
    case 'link': return 'neutral';
    default: return 'neutral';
  }
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function PortalLibraryPage() {
  const t = useTranslations('portal.library');
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<LibraryItem | null>(null);

  // Debounce search
  const handleSearchChange = (value: string) => {
    setSearch(value);
    clearTimeout((handleSearchChange as { _t?: ReturnType<typeof setTimeout> })._t);
    (handleSearchChange as { _t?: ReturnType<typeof setTimeout> })._t = setTimeout(() => {
      setDebouncedSearch(value);
    }, 350);
  };

  const queryKey = ['portal-library', activeTab, debouncedSearch];

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => {
      if (activeTab === 'favorites') {
        return portalApi.get<ListResponse>('/api/portal/library', {
          query: { favorites: 1 },
        });
      }
      return portalApi.get<ListResponse>('/api/portal/library', {
        query: {
          type: activeTab === 'all' ? undefined : activeTab,
          search: debouncedSearch || undefined,
        },
      });
    },
  });

  const favoriteMutation = useMutation({
    mutationFn: (itemId: string) =>
      portalApi.post<{ isFavorited: boolean }>(`/api/portal/library/${itemId}/favorite`),
    onSuccess: (result, itemId) => {
      void queryClient.invalidateQueries({ queryKey: ['portal-library'] });
      // Optimistically update the drawer item.
      if (selectedItem?.id === itemId) {
        setSelectedItem((prev) => prev ? { ...prev, isFavorited: result.isFavorited } : null);
      }
    },
  });

  const items = data?.items ?? [];

  const tabs: Array<{ key: FilterTab; label: string }> = [
    { key: 'all', label: t('all') },
    { key: 'pdf', label: t('pdf') },
    { key: 'link', label: t('link') },
    { key: 'video', label: t('video') },
    { key: 'image', label: t('image') },
    { key: 'favorites', label: t('favorites') },
  ];

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '0 var(--pad-page) 40px' }}>
      {/* Header */}
      <h1
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: 'var(--fg-primary)',
          margin: '0 0 20px',
        }}
      >
        {t('title')}
      </h1>

      {/* Search */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ position: 'relative', maxWidth: 400 }}>
          <Icon
            name="search"
            size={16}
            style={{
              position: 'absolute',
              insetInlineStart: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--fg-tertiary)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="search"
            className="input"
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder={t('search')}
            style={{ paddingInlineStart: 36 }}
          />
        </div>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 4,
          marginBottom: 24,
          flexWrap: 'wrap',
          borderBottom: '1px solid var(--border)',
          paddingBottom: 0,
        }}
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: '8px 16px',
              fontSize: 14,
              fontWeight: activeTab === tab.key ? 600 : 400,
              color: activeTab === tab.key ? 'var(--primary)' : 'var(--fg-secondary)',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === tab.key
                ? '2px solid var(--primary)'
                : '2px solid transparent',
              cursor: 'pointer',
              transition: 'all 120ms',
              marginBottom: -1,
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      {isLoading ? (
        <LibrarySkeleton />
      ) : items.length === 0 ? (
        <EmptyState
          icon="library"
          title={activeTab === 'favorites' ? t('emptyFavorites') : t('empty')}
        />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: 16,
          }}
        >
          {items.map((item) => (
            <LibraryCard
              key={item.id}
              item={item}
              typeLabel={t(item.type as ItemType)}
              favoriteLabel={item.isFavorited ? t('unfavorite') : t('favorite')}
              onOpen={() => setSelectedItem(item)}
              onToggleFavorite={(e) => {
                e.stopPropagation();
                favoriteMutation.mutate(item.id);
              }}
            />
          ))}
        </div>
      )}

      {/* Detail drawer */}
      {selectedItem && (
        <LibraryDrawer
          item={selectedItem}
          typeLabel={t(selectedItem.type as ItemType)}
          openLabel={t('open')}
          favoriteLabel={selectedItem.isFavorited ? t('unfavorite') : t('favorite')}
          onClose={() => setSelectedItem(null)}
          onToggleFavorite={() => favoriteMutation.mutate(selectedItem.id)}
          togglingFavorite={favoriteMutation.isPending}
        />
      )}
    </div>
  );
}

// ── LibraryCard ────────────────────────────────────────────────────────────────

function LibraryCard({
  item,
  typeLabel,
  favoriteLabel,
  onOpen,
  onToggleFavorite,
}: {
  item: LibraryItem;
  typeLabel: string;
  favoriteLabel: string;
  onOpen: () => void;
  onToggleFavorite: (e: React.MouseEvent) => void;
}) {
  return (
    <Card pad hover onClick={onOpen} style={{ cursor: 'pointer', position: 'relative' }}>
      {/* Thumbnail placeholder */}
      <div
        style={{
          width: '100%',
          height: 100,
          borderRadius: 'var(--r-md)',
          background: 'var(--primary-soft)',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--primary)',
          marginBottom: 12,
        }}
      >
        <Icon name={typeIcon(item.type)} size={32} />
      </div>

      {/* Type badge + favorite */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 6,
        }}
      >
        <Badge variant={typeBadgeVariant(item.type)}>{typeLabel}</Badge>
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={favoriteLabel}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 4,
            color: item.isFavorited ? 'var(--warning)' : 'var(--fg-muted)',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <Icon name={item.isFavorited ? 'starFilled' : 'star'} size={16} />
        </button>
      </div>

      {/* Title */}
      <div
        style={{
          fontSize: 14,
          fontWeight: 600,
          color: 'var(--fg-primary)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {item.name}
      </div>
    </Card>
  );
}

// ── LibraryDrawer ──────────────────────────────────────────────────────────────

function LibraryDrawer({
  item,
  typeLabel,
  openLabel,
  favoriteLabel,
  onClose,
  onToggleFavorite,
  togglingFavorite,
}: {
  item: LibraryItem;
  typeLabel: string;
  openLabel: string;
  favoriteLabel: string;
  onClose: () => void;
  onToggleFavorite: () => void;
  togglingFavorite: boolean;
}) {
  return (
    <Drawer
      title={item.name}
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
          {item.url && (
            <Button
              variant="primary"
              icon="externalLink"
              onClick={() => window.open(item.url!, '_blank', 'noopener,noreferrer')}
            >
              {openLabel}
            </Button>
          )}
          <Button
            variant="ghost"
            icon={item.isFavorited ? 'starFilled' : 'star'}
            loading={togglingFavorite}
            onClick={onToggleFavorite}
          >
            {favoriteLabel}
          </Button>
        </div>
      }
    >
      {/* Type badge */}
      <div style={{ marginBottom: 16 }}>
        <Badge variant={typeBadgeVariant(item.type)}>{typeLabel}</Badge>
      </div>

      {/* Thumbnail */}
      <div
        style={{
          width: '100%',
          height: 140,
          borderRadius: 'var(--r-md)',
          background: 'var(--primary-soft)',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--primary)',
          marginBottom: 16,
        }}
      >
        <Icon name={typeIcon(item.type)} size={48} />
      </div>

      {/* Description */}
      {item.description && (
        <p
          style={{
            fontSize: 14,
            color: 'var(--fg-secondary)',
            lineHeight: 1.6,
            margin: 0,
          }}
        >
          {item.description}
        </p>
      )}
    </Drawer>
  );
}

// ── Skeleton ───────────────────────────────────────────────────────────────────

function LibrarySkeleton() {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
        gap: 16,
      }}
    >
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <Card key={i} pad>
          <Skeleton h={100} r={8} style={{ marginBottom: 12 }} />
          <Skeleton h={20} w="40%" style={{ marginBottom: 8 }} />
          <Skeleton h={16} w="80%" />
        </Card>
      ))}
    </div>
  );
}
