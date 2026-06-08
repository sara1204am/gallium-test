'use client';
import { useState, useCallback } from 'react';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { useTranslations } from 'next-intl';
import { MarketplaceCard } from './MarketplaceCard';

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
  initialItems: MarketplaceItem[];
  categories: Array<{ category: string; count: number }>;
}

export interface ImportResult {
  id: string;
  name: string;
  requiresDatasourceSetup?: boolean;
  datasourcesToReconfigure?: string[];
}

export function MarketplaceGrid({ initialItems, categories }: Props) {
  const t = useTranslations('reports.marketplace');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('');
  const [items, setItems] = useState(initialItems);
  const [imported, setImported] = useState<Set<string>>(new Set());

  const categoryOptions = [
    { label: t('allCategories'), value: '' },
    ...categories.map((c) => ({ label: c.category, value: c.category })),
  ];

  const filtered = items.filter((item) => {
    const matchSearch = !search || item.name.toLowerCase().includes(search.toLowerCase());
    const matchCategory = !category || item.category === category;
    return matchSearch && matchCategory;
  });

  const handleImport = useCallback(async (id: string): Promise<ImportResult> => {
    const csrf = document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('ga10_csrf='))?.split('=')[1];
    const res = await fetch(`/api/reports/marketplace/${id}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
      },
      body: JSON.stringify({ action: 'import' }),
    });
    if (!res.ok) throw new Error('Import failed');
    const result = (await res.json()) as ImportResult;
    setImported((prev) => new Set([...prev, id]));
    setItems((prev) => prev.filter((i) => i.id !== id));
    return result;
  }, []);

  return (
    <div className="flex flex-col gap-4">
      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <InputText
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('searchPlaceholder')}
          className="flex-1 min-w-[200px]"
        />
        <Dropdown
          value={category}
          options={categoryOptions}
          onChange={(e) => setCategory(e.value as string)}
          placeholder={t('allCategories')}
          className="min-w-[160px]"
        />
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-[var(--color-muted)]">
          <i className="pi pi-inbox text-4xl mb-3" />
          <p className="text-sm">{t('empty')}</p>
        </div>
      ) : (
        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
          {filtered.map((item) => (
            <MarketplaceCard key={item.id} item={item} onImport={handleImport} />
          ))}
        </div>
      )}

      {imported.size > 0 && (
        <p className="text-sm text-[var(--color-muted)] text-center">
          {t('importedCount', { count: imported.size })}
        </p>
      )}
    </div>
  );
}
