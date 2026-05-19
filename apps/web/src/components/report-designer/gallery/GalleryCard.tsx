'use client';

// Report Designer — one gallery card (a report definition or a template).

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import type { ReportDefinition } from '@/lib/api/report-definition';

interface GalleryCardProps {
  definition: ReportDefinition;
  /** Fired for a report card's Delete action. Omitted for template cards. */
  onDelete?: (id: string) => void;
  /** Fired for a template card's "Use this template" action. */
  onUseTemplate?: (definition: ReportDefinition) => void;
}

/**
 * A single card in the report gallery. Reports link straight into the designer
 * and expose Publish/Delete; templates expose "Use this template".
 */
export function GalleryCard({
  definition,
  onDelete,
  onUseTemplate,
}: GalleryCardProps) {
  const t = useTranslations('reportDesigner.gallery');
  const isTemplate = definition.kind === 'template';

  return (
    <article
      className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4"
      data-testid="gallery-card"
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/reports-builder/${definition.id}`}
          className="text-[15px] font-semibold text-[var(--color-fg)] no-underline hover:underline"
        >
          {definition.name}
        </Link>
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

      {definition.description && (
        <p className="m-0 text-[13px] text-[var(--color-muted)]">
          {definition.description}
        </p>
      )}

      <p className="m-0 text-[12px] text-[var(--color-muted)]">
        {t('queryLabel')}:{' '}
        <code className="font-mono text-[11px]">{definition.queryKey || '—'}</code>
        {' · '}
        {t('versionLabel', { version: definition.version })}
      </p>

      {definition.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {definition.tags.map((tag) => (
            <Tag key={tag} value={tag} className="text-[10px]" />
          ))}
        </div>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        {isTemplate ? (
          <Button
            type="button"
            label={t('useTemplate')}
            icon="pi pi-copy"
            size="small"
            onClick={() => onUseTemplate?.(definition)}
          />
        ) : (
          <>
            <Link href={`/reports-builder/${definition.id}`}>
              <Button
                type="button"
                label={t('openDesigner')}
                icon="pi pi-pencil"
                size="small"
                outlined
              />
            </Link>
            {onDelete && (
              <Button
                type="button"
                label={t('deleteConfirm')}
                aria-label={t('deleteConfirm')}
                icon="pi pi-trash"
                size="small"
                severity="danger"
                text
                onClick={() => onDelete(definition.id)}
              />
            )}
          </>
        )}
      </div>
    </article>
  );
}
