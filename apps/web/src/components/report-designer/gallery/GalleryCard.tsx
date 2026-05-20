'use client';

// Report Designer — one gallery card (a report definition or a template).

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import type { ReportDefinition } from '@/lib/api/report-definition';

interface GalleryCardProps {
  definition: ReportDefinition;
  /** Fired for a report card's Delete action. Omitted for template cards. */
  onDelete?: (id: string) => void;
  /** Fired for a template card's "Use this template" action. */
  onUseTemplate?: (definition: ReportDefinition) => void;
  disabled?: boolean;
  isDeleting?: boolean;
}

/**
 * For custom-query reports whose `tags` field was created before model-name
 * tagging was implemented (tags=[]) we fall back to fetching the underlying
 * `custom_query_definition` and reading its `models` array.
 *
 * Returns null while loading or if not a custom report.
 */
function useModelBadge(definition: ReportDefinition): string | null {
  const isCustom = definition.queryKey?.startsWith('custom:');
  const hasTagsAlready = isCustom && definition.tags.length > 0;

  // Extract the UUID part from "custom:<uuid>"
  const customId = isCustom ? definition.queryKey.slice('custom:'.length) : null;

  // Fetch only when tags are missing — most cards will skip this
  const { data } = useQuery({
    queryKey: ['custom-query-def-models', customId],
    queryFn: async () => {
      const res = await fetch(
        `/api/reports/query-builder/definitions/${encodeURIComponent(customId!)}`,
        { credentials: 'include' },
      );
      if (!res.ok) return null;
      const body = await res.json() as { models?: string[] };
      return body.models ?? null;
    },
    enabled: isCustom === true && !hasTagsAlready && !!customId,
    staleTime: 60_000,
  });

  if (!isCustom) return null;

  // Prefer tags already on the record; fall back to the fetched models
  const models = hasTagsAlready ? definition.tags : (data ?? []);
  if (models.length === 0) return null;

  return models
    .map((m) => m.charAt(0).toUpperCase() + m.slice(1))
    .join(' + ');
}

/**
 * A single card in the report gallery. Reports link straight into the designer
 * and expose Publish/Delete; templates expose "Use this template".
 */
export function GalleryCard({
  definition,
  onDelete,
  onUseTemplate,
  disabled = false,
  isDeleting = false,
}: GalleryCardProps) {
  const t = useTranslations('reportDesigner.gallery');
  const isTemplate = definition.kind === 'template';
  const isCustomQuery = definition.queryKey?.startsWith('custom:');

  const modelBadge = useModelBadge(definition);

  return (
    <article
      className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4"
      data-testid="gallery-card"
    >
      {/* ── Header row: name + status badges ── */}
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/reports-builder/${definition.id}`}
          className="text-[15px] font-semibold text-[var(--color-fg)] no-underline hover:underline"
        >
          {definition.name}
        </Link>
        <div className="flex shrink-0 flex-wrap items-start gap-1">
          {isCustomQuery && (
            <Tag value={t('kindCustomQuery')} severity="secondary" />
          )}
          {isTemplate ? (
            <Tag value={t('kindTemplate')} severity="info" />
          ) : (
            <Tag
              value={
                definition.status === 'published'
                  ? t('statusPublished')
                  : t('statusDraft')
              }
              severity={definition.status === 'published' ? 'success' : 'warning'}
            />
          )}
        </div>
      </div>

      {/* ── Description ── */}
      {definition.description && (
        <p className="m-0 text-[13px] text-[var(--color-muted)]">
          {definition.description}
        </p>
      )}

      {/* ── Model badge — custom queries only ── */}
      {modelBadge && (
        <div className="flex flex-wrap items-center gap-1.5">
          <i className="pi pi-database text-[10px] text-[var(--color-primary)]" aria-hidden />
          <span className="rounded-full border border-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-primary)]">
            {modelBadge}
          </span>
        </div>
      )}

      {/* ── Source & version meta ── */}
      <p className="m-0 text-[12px] text-[var(--color-muted)]">
        {t('queryLabel')}:{' '}
        <code className="font-mono text-[11px]">{definition.queryKey || '—'}</code>
        {' · '}
        {t('versionLabel', { version: definition.version })}
      </p>

      {/* ── Generic tags (non-custom reports only) ── */}
      {definition.tags.length > 0 && !isCustomQuery && (
        <div className="flex flex-wrap gap-1">
          {definition.tags.map((tag) => (
            <Tag key={tag} value={tag} className="text-[10px]" />
          ))}
        </div>
      )}

      {/* ── Actions ── */}
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        {isTemplate ? (
          <Button
            type="button"
            label={t('useTemplate')}
            icon="pi pi-copy"
            size="small"
            onClick={() => onUseTemplate?.(definition)}
            disabled={disabled}
          />
        ) : (
          <>
            {disabled ? (
              <Button
                type="button"
                label={t('openDesigner')}
                icon="pi pi-pencil"
                size="small"
                outlined
                disabled
              />
            ) : (
              <Link href={`/reports-builder/${definition.id}`}>
                <Button
                  type="button"
                  label={t('openDesigner')}
                  icon="pi pi-pencil"
                  size="small"
                  outlined
                />
              </Link>
            )}
            {/* Run button — only for published custom-query reports */}
            {isCustomQuery && definition.status === 'published' && (
              disabled ? (
                <Button
                  type="button"
                  label={t('runReport')}
                  icon="pi pi-play"
                  size="small"
                  severity="success"
                  outlined
                  disabled
                />
              ) : (
                <Link href={`/reports?runId=${definition.id}`}>
                  <Button
                    type="button"
                    label={t('runReport')}
                    icon="pi pi-play"
                    size="small"
                    severity="success"
                    outlined
                  />
                </Link>
              )
            )}
            {onDelete && (
              <Button
                type="button"
                label={t('delete')}
                aria-label={t('delete')}
                icon="pi pi-trash"
                size="small"
                severity="danger"
                outlined
                tooltip={t('deleteConfirm')}
                tooltipOptions={{ position: 'top' }}
                onClick={() => onDelete(definition.id)}
                disabled={disabled && !isDeleting}
                loading={isDeleting}
              />
            )}
          </>
        )}
      </div>
    </article>
  );
}
