'use client';

// ActiveFilterChips — dismissible chips for the currently-active URL filters
// plus a "Clear all" action. Self-contained: reads/writes the URL params directly
// (param keys: types, statuses, categories, tags, starred). Ports the chip/removal
// logic from the previous library-client.tsx ActiveFilterChips.

import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/library/ui/Icon';

interface Chip {
  key: string;
  label: string;
  remove: () => void;
}

export function ActiveFilterChips() {
  const t = useTranslations('dashboardPages');
  const router = useRouter();
  const searchParams = useSearchParams();

  const types = searchParams.get('types')?.split(',').filter(Boolean) ?? [];
  const statuses = searchParams.get('statuses')?.split(',').filter(Boolean) ?? [];
  const categories = searchParams.get('categories')?.split(',').filter(Boolean) ?? [];
  const tags = searchParams.get('tags')?.split(',').filter(Boolean) ?? [];
  const starred = searchParams.get('starred') === '1';

  const hasAny =
    types.length > 0 ||
    statuses.length > 0 ||
    categories.length > 0 ||
    tags.length > 0 ||
    starred;
  if (!hasAny) return null;

  function removeMulti(key: string, value: string) {
    const p = new URLSearchParams(searchParams.toString());
    const current = p.get(key)?.split(',').filter(Boolean) ?? [];
    const next = current.filter((v) => v !== value);
    if (next.length === 0) p.delete(key);
    else p.set(key, next.join(','));
    router.replace(`?${p.toString()}`, { scroll: false });
  }

  function removeSingle(key: string) {
    const p = new URLSearchParams(searchParams.toString());
    p.delete(key);
    router.replace(`?${p.toString()}`, { scroll: false });
  }

  function clearAll() {
    router.replace('?', { scroll: false });
  }

  const chips: Chip[] = [
    ...types.map((v) => ({
      key: `type:${v}`,
      label: t(`library.types.${v}`),
      remove: () => removeMulti('types', v),
    })),
    ...statuses.map((v) => ({
      key: `status:${v}`,
      label: t(`library.status.${v}`),
      remove: () => removeMulti('statuses', v),
    })),
    ...categories.map((v) => ({
      key: `cat:${v}`,
      label: v,
      remove: () => removeMulti('categories', v),
    })),
    ...tags.map((v) => ({
      key: `tag:${v}`,
      label: `#${v}`,
      remove: () => removeMulti('tags', v),
    })),
    ...(starred
      ? [
          {
            key: 'starred',
            label: t('library.chips.starredOnly'),
            remove: () => removeSingle('starred'),
          },
        ]
      : []),
  ];

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '6px 0 8px' }}>
      {chips.map(({ key, label, remove }) => (
        <span
          key={key}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '3px 6px 3px 10px',
            background: 'var(--lib-accent-surf)',
            color: 'var(--lib-accent)',
            border: '1px solid var(--lib-accent-border)',
            borderRadius: 20,
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          {label}
          <button
            type="button"
            onClick={remove}
            aria-label={t('library.chips.remove', { label })}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'inherit',
              padding: 2,
              display: 'inline-flex',
              alignItems: 'center',
              lineHeight: 1,
            }}
          >
            <Icon name="x" size={12} />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={clearAll}
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          fontSize: 13,
          color: 'var(--lib-fg-muted)',
          textDecoration: 'underline',
          padding: '2px 4px',
        }}
      >
        {t('library.chips.clearAll')}
      </button>
    </div>
  );
}
