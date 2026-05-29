// ResourceDetailModal — the detail "View" modal (tmp/library/CLAUDE.md §8.6).
//
// hideHeader, 780px wide, three tabs: Details / Statistics / Preview. Visibility
// is driven by the store `detailResource`. A custom header renders the type
// icon + name + StatusPill + category + "N of M" counter + prev/next chevrons
// (driven by the store's `detailOrder`/`stepDetail`) + close.
//
//  • Details: metadata grid + description + URL/copy (links) + short-link
//    generator (idle → 24/48/72h config → done, using enableQuickLink /
//    disableQuickLink) + AI summary card + related items.
//  • Statistics: 3 stat cards + a real 30-day trend line (SVG) from getLibraryStats.
//  • Preview: a SANDBOXED iframe browser-mock for links, or a file icon card +
//    download. logLibraryAccess('view') fires when the modal opens; downloads
//    log 'download', previews log 'preview'.
//
// A right-hand action column carries Download/Open (primary), Star/Edit/Delete,
// and an "Open full view" link to the deep-dive page `/library/{id}`.
'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import {
  type LibraryItem,
  type LibraryStats,
  disableQuickLink,
  enableQuickLink,
  getDownloadUrl,
  getLibraryStats,
  getRelatedItems,
  logLibraryAccess,
} from '@/lib/api/library';
import { useToast } from '@/context/ToastContext';
import { useLibraryStore } from '@/store/library';
import { TYPE_META } from '@/lib/library-constants';
import { deriveFormat, formatBytes, getPopularity } from '@/lib/resource-utils';
import { formatDate } from '@/lib/format/datetime';
import { Modal } from '@/components/library/ui/Modal';
import { Icon, type IconName } from '@/components/library/ui/Icon';
import { StatusPill } from '@/components/library/cells/StatusPill';
import { CategoryDot } from '@/components/library/cells/CategoryDot';
import { FormatBadge } from '@/components/library/cells/FormatBadge';

export interface ResourceDetailModalProps {
  onEdit: (item: LibraryItem) => void;
  onDelete: (item: LibraryItem) => void;
  onToggleStar: (item: LibraryItem) => void;
}

type Tab = 'details' | 'stats' | 'preview';

export function ResourceDetailModal({ onEdit, onDelete, onToggleStar }: ResourceDetailModalProps) {
  const t = useTranslations('dashboardPages');
  const detailResource = useLibraryStore((s) => s.detailResource);
  const setDetailResource = useLibraryStore((s) => s.setDetailResource);
  const detailOrder = useLibraryStore((s) => s.detailOrder);
  const detailIndex = useLibraryStore((s) => s.detailIndex);
  const hasPrevDetail = useLibraryStore((s) => s.hasPrevDetail);
  const hasNextDetail = useLibraryStore((s) => s.hasNextDetail);
  const stepDetail = useLibraryStore((s) => s.stepDetail);

  const [tab, setTab] = useState<Tab>('details');
  const r = detailResource;

  // Reset to Details + log a view whenever the focused resource changes.
  useEffect(() => {
    if (!r) return;
    setTab('details');
    void logLibraryAccess(r.id, 'view').catch(() => {});
  }, [r]);

  const close = () => setDetailResource(null);

  const step = (delta: 1 | -1) => {
    const nextId = stepDetail(delta);
    if (!nextId) return;
    // The detail nav works on the in-memory order; the resolved item lives in
    // Query. We carry the resolver from the caller via a global lookup hook —
    // here we simply look it up from the order via a custom event. To keep the
    // modal self-contained, we re-fetch by id is unnecessary: the parent owns
    // the data, so we dispatch via the store. We instead expose the id through
    // a window-scoped resolver the parent registers.
    const resolve = detailResolver;
    if (resolve) {
      const next = resolve(nextId);
      if (next) setDetailResource(next);
    }
  };

  if (!r) return null;
  const meta = TYPE_META[r.type];
  const isLink = r.type === 'link';

  return (
    <Modal visible={Boolean(r)} onHide={close} width="780px" hideHeader>
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
        {/* Custom header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '14px 20px',
            borderBottom: '1px solid var(--lib-border)',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              background: meta.bg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon name={meta.icon as IconName} size={15} color={meta.color} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2
              style={{
                margin: 0,
                fontSize: 15,
                fontWeight: 800,
                color: 'var(--lib-fg)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {r.name}
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 2 }}>
              <StatusPill status={r.status} />
              <span style={{ color: 'var(--lib-border)' }}>·</span>
              <CategoryDot category={r.categoryCt} />
              {detailOrder.length > 0 ? (
                <>
                  <span style={{ color: 'var(--lib-border)' }}>·</span>
                  <span style={{ fontSize: 11, color: 'var(--lib-fg-subtle)' }}>
                    {t('library.detail.counter', {
                      index: detailIndex + 1,
                      total: detailOrder.length,
                    })}
                  </span>
                </>
              ) : null}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
            <NavBtn
              icon="chevLeft"
              disabled={!hasPrevDetail()}
              onClick={() => step(-1)}
              title={t('library.detail.previous')}
            />
            <NavBtn
              icon="chevRight"
              disabled={!hasNextDetail()}
              onClick={() => step(1)}
              title={t('library.detail.next')}
            />
            <div style={{ width: 1, height: 18, background: 'var(--lib-border)', margin: '0 4px' }} />
            <NavBtn icon="x" onClick={close} title={t('library.actions.close')} />
          </div>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: 'flex',
            padding: '0 20px',
            borderBottom: '1px solid var(--lib-border)',
            flexShrink: 0,
          }}
        >
          {(
            [
              { key: 'details', label: t('library.detail.tabs.details') },
              { key: 'stats', label: t('library.detail.tabs.statistics') },
              { key: 'preview', label: t('library.detail.tabs.preview') },
            ] as { key: Tab; label: string }[]
          ).map((tb) => {
            const active = tab === tb.key;
            return (
              <button
                key={tb.key}
                type="button"
                onClick={() => setTab(tb.key)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '10px 16px',
                  fontSize: 13,
                  fontWeight: active ? 800 : 500,
                  color: active ? 'var(--lib-accent)' : 'var(--lib-fg-muted)',
                  borderBottom: active ? '2px solid var(--lib-accent)' : '2px solid transparent',
                  marginBottom: -1,
                  fontFamily: 'inherit',
                }}
              >
                {tb.label}
              </button>
            );
          })}
        </div>

        <div style={{ overflowY: 'auto', flex: 1 }}>
          {tab === 'details' ? (
            <DetailsTab
              r={r}
              isLink={isLink}
              onEdit={() => {
                onEdit(r);
                close();
              }}
              onDelete={() => {
                onDelete(r);
                close();
              }}
              onToggleStar={() => onToggleStar(r)}
            />
          ) : null}
          {tab === 'stats' ? <StatsTab r={r} /> : null}
          {tab === 'preview' ? <PreviewTab r={r} isLink={isLink} /> : null}
        </div>
      </div>
    </Modal>
  );
}

// A lightweight resolver the parent (LibraryApp) registers so prev/next can map
// an id from `detailOrder` back to a fresh `LibraryItem` held by Query.
let detailResolver: ((id: string) => LibraryItem | null) | null = null;
/** Register the id→item resolver used by the detail modal's prev/next nav. */
export function setDetailResolver(fn: ((id: string) => LibraryItem | null) | null): void {
  detailResolver = fn;
}

// ── Details tab ───────────────────────────────────────────────────────────────
interface DetailsTabProps {
  r: LibraryItem;
  isLink: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggleStar: () => void;
}

type ShortLinkPhase = 'idle' | 'config' | 'done';

function DetailsTab({ r, isLink, onEdit, onDelete, onToggleStar }: DetailsTabProps) {
  const t = useTranslations('dashboardPages');
  const toast = useToast();
  const [slPhase, setSlPhase] = useState<ShortLinkPhase>(r.quickLink ? 'done' : 'idle');
  const [slExpiry, setSlExpiry] = useState<'24' | '48' | '72'>('24');
  const [slUrl, setSlUrl] = useState<string | null>(
    r.quickLink ? `${appOrigin()}/s/${r.quickLink}` : null,
  );
  const [slLoading, setSlLoading] = useState(false);
  const format = deriveFormat(r.fileName, r.fileMime);

  const copy = (text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    toast.success(t('library.toast.copied'));
  };

  const generateShortLink = async () => {
    setSlLoading(true);
    try {
      const res = await enableQuickLink(r.id);
      setSlUrl(res.url);
      setSlPhase('done');
    } catch {
      toast.error(t('library.detail.shortLink.error'));
    } finally {
      setSlLoading(false);
    }
  };

  const resetShortLink = async () => {
    if (r.quickLink || slUrl) {
      try {
        await disableQuickLink(r.id);
      } catch {
        /* best-effort */
      }
    }
    setSlPhase('idle');
    setSlUrl(null);
  };

  const download = async () => {
    try {
      const { url } = await getDownloadUrl(r.id);
      void logLibraryAccess(r.id, 'download').catch(() => {});
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error(t('library.toast.downloadFailed'));
    }
  };

  return (
    <div style={{ padding: 20, display: 'grid', gridTemplateColumns: '1fr 220px', gap: 22 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {r.description ? (
          <p style={{ margin: 0, fontSize: 14, color: 'var(--lib-fg-muted)', lineHeight: 1.65 }}>
            {r.description}
          </p>
        ) : null}

        <dl style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 18px', margin: 0 }}>
          <DItem label={t('library.fields.type')}>
            <span style={{ textTransform: 'capitalize', fontSize: 13 }}>{r.type}</span>
          </DItem>
          <DItem label={t('library.fields.format')}>
            <FormatBadge format={format} />
          </DItem>
          <DItem label={t('library.fields.dateAdded')}>
            <span style={{ fontSize: 13 }}>{formatDate(r.createdAt)}</span>
          </DItem>
          <DItem label={t('library.fields.lastAccessed')}>
            <span style={{ fontSize: 13 }}>
              {r.lastAccessed ? formatDate(r.lastAccessed) : t('library.fields.never')}
            </span>
          </DItem>
          <DItem label={t('library.fields.size')}>
            <span style={{ fontSize: 13 }}>{formatBytes(r.fileSize)}</span>
          </DItem>
          <DItem label={t('library.fields.viewsDownloads')}>
            <span style={{ fontSize: 13 }}>
              {r.viewCount} / {r.downloadCount}
            </span>
          </DItem>
          <DItem label={t('library.fields.tags')} span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {r.tags.length > 0 ? (
                r.tags.map((tag) => (
                  <span
                    key={tag}
                    style={{
                      padding: '2px 8px',
                      borderRadius: 12,
                      background: 'var(--lib-accent-surf)',
                      color: 'var(--lib-accent)',
                      fontSize: 11,
                      fontWeight: 700,
                      border: '1px solid var(--lib-accent-border)',
                    }}
                  >
                    {tag}
                  </span>
                ))
              ) : (
                <span style={{ fontSize: 13, color: 'var(--lib-fg-subtle)' }}>
                  {t('library.fields.noTags')}
                </span>
              )}
            </div>
          </DItem>
        </dl>

        {isLink && r.url ? (
          <div
            style={{
              padding: '10px 12px',
              border: '1px solid var(--lib-border)',
              borderRadius: 'var(--lib-radius-md, 8px)',
              background: 'var(--lib-surface-2)',
            }}
          >
            <div style={labelCaps}>{t('library.fields.url')}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <a
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: 12.5,
                  color: 'var(--lib-accent)',
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {r.url}
              </a>
              <button
                type="button"
                aria-label={t('library.toast.copied')}
                onClick={() => r.url && copy(r.url)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}
              >
                <Icon name="copy" size={13} color="var(--lib-fg-muted)" />
              </button>
            </div>
          </div>
        ) : null}

        {/* Short link generator */}
        <div
          style={{
            padding: '12px 14px',
            border: '1px solid var(--lib-border)',
            borderRadius: 'var(--lib-radius-lg, 10px)',
            background: 'var(--lib-surface-2)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: slPhase === 'idle' ? 0 : 10,
            }}
          >
            <div style={labelCaps}>{t('library.detail.shortLink.title')}</div>
            {slPhase !== 'idle' ? (
              <button
                type="button"
                onClick={() => void resetShortLink()}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 11,
                  color: 'var(--lib-fg-subtle)',
                  fontWeight: 600,
                  padding: 0,
                }}
              >
                {t('library.detail.shortLink.reset')}
              </button>
            ) : null}
          </div>
          {slPhase === 'idle' ? (
            <Button
              label={t('library.detail.shortLink.generate')}
              icon="pi pi-link"
              outlined
              size="small"
              onClick={() => setSlPhase('config')}
              style={{ width: '100%', marginTop: 8, justifyContent: 'center' }}
            />
          ) : null}
          {slPhase === 'config' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--lib-fg-muted)' }}>
                {t('library.detail.shortLink.expiresIn')}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['24', '48', '72'] as const).map((h) => {
                  const active = slExpiry === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setSlExpiry(h)}
                      style={{
                        flex: 1,
                        padding: '6px 4px',
                        border: `1px solid ${active ? 'var(--lib-accent)' : 'var(--lib-border)'}`,
                        borderRadius: 7,
                        background: active ? 'var(--lib-accent-surf)' : 'var(--lib-surface)',
                        color: active ? 'var(--lib-accent)' : 'var(--lib-fg-muted)',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      {t('library.detail.shortLink.hours', { hours: h })}
                    </button>
                  );
                })}
              </div>
              <Button
                label={
                  slLoading
                    ? t('library.detail.shortLink.generating')
                    : t('library.detail.shortLink.generateLink')
                }
                size="small"
                onClick={() => void generateShortLink()}
                disabled={slLoading}
                style={{ width: '100%', justifyContent: 'center' }}
              />
            </div>
          ) : null}
          {slPhase === 'done' && slUrl ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  readOnly
                  value={slUrl}
                  style={{
                    flex: 1,
                    fontFamily: 'monospace',
                    fontSize: 12,
                    padding: '8px 10px',
                    border: '1px solid var(--lib-border)',
                    borderRadius: 'var(--lib-radius-md, 8px)',
                    background: 'var(--lib-surface)',
                    color: 'var(--lib-fg)',
                  }}
                />
                <Button
                  label={t('library.actions.copy')}
                  outlined
                  size="small"
                  onClick={() => copy(slUrl)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: 'var(--lib-fg-subtle)' }}>
                  {t('library.detail.shortLink.expiresInHours', { hours: slExpiry })}
                </span>
                <button
                  type="button"
                  onClick={() => setSlPhase('config')}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 11,
                    color: 'var(--lib-accent)',
                    fontWeight: 700,
                    padding: 0,
                  }}
                >
                  {t('library.detail.shortLink.regenerate')}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* AI summary */}
        {r.aiSummary ? (
          <div
            style={{
              padding: '12px 14px',
              border: '1px solid var(--lib-accent-border)',
              borderRadius: 'var(--lib-radius-lg, 10px)',
              background: 'var(--lib-accent-surf)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 7 }}>
              <Icon name="sparkles" size={13} color="var(--lib-accent)" />
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: 'var(--lib-accent)',
                  textTransform: 'uppercase',
                  letterSpacing: '.06em',
                }}
              >
                {t('library.detail.aiSummary')}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--lib-fg)', lineHeight: 1.65 }}>
              {r.aiSummary}
            </p>
          </div>
        ) : null}

        {/* Related items */}
        <RelatedItems r={r} />
      </div>

      {/* Right action column */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        {isLink ? (
          <a
            href={r.url ?? '#'}
            target="_blank"
            rel="noopener noreferrer"
            style={{ textDecoration: 'none' }}
            onClick={() => void logLibraryAccess(r.id, 'view').catch(() => {})}
          >
            <Button
              label={t('library.actions.openLink')}
              icon="pi pi-external-link"
              size="small"
              style={{ width: '100%', justifyContent: 'center' }}
            />
          </a>
        ) : r.status === 'published' ? (
          <Button
            label={t('library.actions.download')}
            icon="pi pi-download"
            size="small"
            onClick={() => void download()}
            style={{ width: '100%', justifyContent: 'center' }}
          />
        ) : null}

        <Button
          label={r.favorited ? t('library.actions.removeStar') : t('library.actions.star')}
          icon={r.favorited ? 'pi pi-star-fill' : 'pi pi-star'}
          outlined
          size="small"
          onClick={onToggleStar}
          style={{
            width: '100%',
            justifyContent: 'center',
            ...(r.favorited
              ? { color: '#b45309', borderColor: '#fde68a', background: '#fefce8' }
              : {}),
          }}
        />
        <Button
          label={t('library.actions.edit')}
          icon="pi pi-pencil"
          outlined
          size="small"
          onClick={onEdit}
          style={{ width: '100%', justifyContent: 'center' }}
        />
        <Button
          label={t('library.actions.delete')}
          icon="pi pi-trash"
          severity="danger"
          outlined
          size="small"
          onClick={onDelete}
          style={{ width: '100%', justifyContent: 'center' }}
        />

        <Link
          href={`/library/${r.id}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--lib-accent)',
            textDecoration: 'none',
            padding: '6px 0',
          }}
        >
          <Icon name="externalLink" size={12} />
          {t('library.detail.openFullView')}
        </Link>

        <div
          style={{
            borderTop: '1px solid var(--lib-border)',
            paddingTop: 14,
            marginTop: 4,
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: 'var(--lib-fg-subtle)',
              textTransform: 'uppercase',
              letterSpacing: '.07em',
            }}
          >
            {t('library.detail.quickStats')}
          </div>
          {(
            [
              [t('library.stats.views'), String(r.viewCount)],
              [t('library.stats.downloads'), String(r.downloadCount)],
              [t('library.fields.dateAdded'), formatDate(r.createdAt)],
            ] as [string, string][]
          ).map(([label, value]) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: 'var(--lib-fg-muted)' }}>{label}</span>
              <span style={{ fontWeight: 700, color: 'var(--lib-fg)' }}>{value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function RelatedItems({ r }: { r: LibraryItem }) {
  const t = useTranslations('dashboardPages');
  const { data, isLoading } = useQuery({
    queryKey: ['library', r.id, 'related'],
    queryFn: () => getRelatedItems(r.id),
    staleTime: 5 * 60 * 1000,
  });
  const items: LibraryItem[] = data?.items ?? [];
  if (isLoading || items.length === 0) return null;
  return (
    <div>
      <div style={{ ...labelCaps, marginBottom: 8 }}>{t('library.detail.related')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.slice(0, 4).map((it) => {
          const m = TYPE_META[it.type];
          return (
            <Link
              key={it.id}
              href={`/library/${it.id}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 10px',
                border: '1px solid var(--lib-border)',
                borderRadius: 'var(--lib-radius-md, 8px)',
                textDecoration: 'none',
                background: 'var(--lib-surface)',
              }}
            >
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 6,
                  background: m.bg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon name={m.icon as IconName} size={12} color={m.color} />
              </div>
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--lib-fg)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {it.name}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ── Statistics tab ──────────────────────────────────────────────────────────
function StatsTab({ r }: { r: LibraryItem }) {
  const t = useTranslations('dashboardPages');
  const { data, isLoading } = useQuery<LibraryStats>({
    queryKey: ['library', r.id, 'stats'],
    queryFn: () => getLibraryStats(r.id),
    staleTime: 60 * 1000,
  });

  const stats = data ?? {
    views: r.viewCount,
    downloads: r.downloadCount,
    popularity: getPopularity(r),
    daily: [],
  };

  const cards: { label: string; value: string; color: string; icon: IconName }[] = [
    { label: t('library.stats.totalViews'), value: String(stats.views), color: '#3b82f6', icon: 'eye' },
    { label: t('library.stats.downloads'), value: String(stats.downloads), color: '#10b981', icon: 'download' },
    {
      label: t('library.stats.popularity'),
      value: `${stats.popularity}%`,
      color: '#8b5cf6',
      icon: 'barChart',
    },
  ];

  // 30-day trend polyline (real data when present).
  const W = 520;
  const H = 72;
  const series = stats.daily.length > 0 ? stats.daily.map((d) => d.views) : [0];
  const maxV = Math.max(...series, 1);
  const pts =
    series.length > 1
      ? series
          .map((v, i) => `${(i / (series.length - 1)) * W},${H - (v / maxV) * H * 0.9}`)
          .join(' ')
      : `0,${H} ${W},${H}`;

  return (
    <div style={{ padding: 22 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 14,
          marginBottom: 24,
        }}
      >
        {cards.map((s) => (
          <div
            key={s.label}
            style={{
              padding: '14px 18px',
              border: '1px solid var(--lib-border)',
              borderRadius: 'var(--lib-radius-xl, 12px)',
              background: 'var(--lib-surface)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
              <div
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  background: `${s.color}18`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={s.icon} size={13} color={s.color} />
              </div>
              <span style={{ fontSize: 11, color: 'var(--lib-fg-muted)', fontWeight: 600 }}>
                {s.label}
              </span>
            </div>
            <div
              style={{
                fontSize: 28,
                fontWeight: 900,
                color: 'var(--lib-fg)',
                letterSpacing: '-.02em',
              }}
            >
              {isLoading ? '—' : s.value}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          padding: '16px 20px',
          border: '1px solid var(--lib-border)',
          borderRadius: 'var(--lib-radius-xl, 12px)',
          background: 'var(--lib-surface)',
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--lib-fg)', marginBottom: 14 }}>
          {t('library.stats.views30d')}
        </div>
        <svg
          width="100%"
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          style={{ display: 'block' }}
          role="img"
          aria-label={t('library.stats.views30d')}
        >
          <defs>
            <linearGradient id="libAreaGrad" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--lib-accent)" stopOpacity=".22" />
              <stop offset="100%" stopColor="var(--lib-accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={`0,${H} ${pts} ${W},${H}`} fill="url(#libAreaGrad)" />
          <polyline
            points={pts}
            fill="none"
            stroke="var(--lib-accent)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: 6,
            fontSize: 10.5,
            color: 'var(--lib-fg-subtle)',
          }}
        >
          <span>{t('library.stats.daysAgo')}</span>
          <span>{t('library.stats.today')}</span>
        </div>
      </div>
    </div>
  );
}

// ── Preview tab ───────────────────────────────────────────────────────────────
function PreviewTab({ r, isLink }: { r: LibraryItem; isLink: boolean }) {
  const t = useTranslations('dashboardPages');
  const toast = useToast();
  const meta = TYPE_META[r.type];
  const format = deriveFormat(r.fileName, r.fileMime);

  useEffect(() => {
    void logLibraryAccess(r.id, 'preview').catch(() => {});
  }, [r.id]);

  const download = async () => {
    try {
      const { url } = await getDownloadUrl(r.id);
      void logLibraryAccess(r.id, 'download').catch(() => {});
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error(t('library.toast.downloadFailed'));
    }
  };

  if (isLink) {
    return (
      <div style={{ padding: 22 }}>
        <div
          style={{
            border: '1px solid var(--lib-border)',
            borderRadius: 'var(--lib-radius-xl, 12px)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '8px 12px',
              background: 'var(--lib-surface-2)',
              borderBottom: '1px solid var(--lib-border)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', gap: 5 }}>
              {['#f87171', '#fbbf24', '#34d399'].map((c) => (
                <span key={c} style={{ width: 9, height: 9, borderRadius: '50%', background: c }} />
              ))}
            </div>
            <div
              style={{
                flex: 1,
                background: 'var(--lib-surface)',
                border: '1px solid var(--lib-border)',
                borderRadius: 5,
                padding: '3px 10px',
                fontSize: 11.5,
                color: 'var(--lib-fg-muted)',
                textAlign: 'center',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {r.url ?? 'https://...'}
            </div>
          </div>
          {r.url ? (
            <iframe
              title={r.name}
              src={r.url}
              // SANDBOXED: no allow-scripts/allow-same-origin → the embedded
              // page cannot run scripts or reach the parent origin.
              sandbox=""
              referrerPolicy="no-referrer"
              loading="lazy"
              style={{ width: '100%', height: 320, border: 'none', background: 'var(--lib-surface)' }}
            />
          ) : (
            <div
              style={{
                height: 220,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
              }}
            >
              <Icon name="link" size={28} color="var(--lib-fg-subtle)" />
              <span style={{ fontSize: 13, color: 'var(--lib-fg-muted)' }}>
                {t('library.preview.notAvailable')}
              </span>
            </div>
          )}
        </div>
        {r.url ? (
          <div style={{ marginTop: 12, textAlign: 'center' }}>
            <a
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 13, color: 'var(--lib-accent)', fontWeight: 600 }}
            >
              {t('library.preview.openNewTab')}
            </a>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div style={{ padding: 22, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          border: '1px solid var(--lib-border)',
          borderRadius: 'var(--lib-radius-xl, 12px)',
          padding: '40px 32px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
          background: 'var(--lib-surface-2)',
        }}
      >
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: 16,
            background: meta.bg,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={meta.icon as IconName} size={32} color={meta.color} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--lib-fg)', marginBottom: 4 }}>
            {r.name}
          </div>
          <div style={{ fontSize: 12, color: 'var(--lib-fg-muted)' }}>
            {(format ?? r.type)} · {formatBytes(r.fileSize)}
          </div>
        </div>
        {r.status === 'published' ? (
          <Button
            label={t('library.preview.downloadToView')}
            icon="pi pi-download"
            size="small"
            onClick={() => void download()}
          />
        ) : null}
      </div>
    </div>
  );
}

// ── Tiny helpers ────────────────────────────────────────────────────────────
const labelCaps: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 800,
  color: 'var(--lib-fg-subtle)',
  textTransform: 'uppercase',
  letterSpacing: '.06em',
  marginBottom: 4,
};

function DItem({ label, children, span }: { label: string; children: React.ReactNode; span?: boolean }) {
  return (
    <div style={{ gridColumn: span ? '1 / -1' : undefined }}>
      <dt style={labelCaps}>{label}</dt>
      <dd style={{ margin: 0 }}>{children}</dd>
    </div>
  );
}

function NavBtn({
  icon,
  onClick,
  disabled,
  title,
}: {
  icon: IconName;
  onClick: () => void;
  disabled?: boolean;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      style={{
        background: 'none',
        border: 'none',
        cursor: disabled ? 'not-allowed' : 'pointer',
        padding: 6,
        borderRadius: 6,
        display: 'flex',
        alignItems: 'center',
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Icon name={icon} size={16} color="var(--lib-fg-muted)" />
    </button>
  );
}

/** Best-effort app origin for displaying short links (client-only). */
function appOrigin(): string {
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}
