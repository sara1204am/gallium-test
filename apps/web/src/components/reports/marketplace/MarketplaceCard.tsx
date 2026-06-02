'use client';
import { useState } from 'react';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { ImportResult } from './MarketplaceGrid';

const CATEGORY_ICONS: Record<string, string> = {
  general: 'pi-file',
  beneficiary: 'pi-users',
  finance: 'pi-dollar',
  hr: 'pi-briefcase',
  compliance: 'pi-shield',
};

interface MarketplaceItem {
  id: string;
  name: string;
  description?: string | null;
  category: string;
  tags: string[];
  engine: string;
  thumbnail?: string | null;
  datasources: unknown;
}

interface Props {
  item: MarketplaceItem;
  onImport: (id: string) => Promise<ImportResult>;
}

export function MarketplaceCard({ item, onImport }: Props) {
  const t = useTranslations('reports.marketplace');
  const router = useRouter();
  const [importing, setImporting] = useState(false);

  const handleImport = async () => {
    setImporting(true);
    try {
      const result = await onImport(item.id);
      // BL-06: templates with internal/SQL/relative datasources need
      // reconfiguration — drop the user into the designer to set them up
      // instead of the templates list.
      if (result?.requiresDatasourceSetup) {
        router.push(`/reports/designer/${result.id}?setup=datasources`);
      } else {
        router.push('/reports/templates');
      }
      // Invalidate the Router Cache so the freshly imported "<name> (copy)" draft
      // is actually listed — without this the destination shows a stale render and
      // the import looks like it "disappeared".
      router.refresh();
    } finally {
      setImporting(false);
    }
  };

  const icon = CATEGORY_ICONS[item.category] ?? 'pi-file';

  return (
    <div className="flex flex-col rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] overflow-hidden hover:shadow-md transition-shadow">
      {/* Thumbnail */}
      <div className="h-32 bg-[var(--color-surface)] flex items-center justify-center">
        {item.thumbnail ? (
          <img src={item.thumbnail} alt={item.name} className="h-full w-full object-cover" />
        ) : (
          <i className={`pi ${icon} text-4xl text-[var(--color-muted)]`} />
        )}
      </div>

      <div className="flex flex-col gap-2 p-4 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-sm leading-tight line-clamp-2">{item.name}</h3>
          <Tag value={item.engine} severity="secondary" className="shrink-0 text-xs" />
        </div>

        {item.description && (
          <p className="text-xs text-[var(--color-muted)] line-clamp-2">{item.description}</p>
        )}

        {item.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {item.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-muted)]">
                {tag}
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto pt-2">
          <Button
            label={importing ? t('importing') : t('import')}
            icon="pi pi-download"
            className="w-full"
            size="small"
            loading={importing}
            onClick={handleImport}
          />
        </div>
      </div>
    </div>
  );
}
