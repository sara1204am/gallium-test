'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { type CatalogItemRow, listCatalogs, listItems } from '@/lib/api/catalog';

// The catalogs that drive the beneficiary form's dropdown/radio fields.
export const BENEFICIARY_CATALOG_CODES = [
  'GENDER',
  'GRADE_LEVEL',
  'CITY',
  'MARITAL_STATUS',
  'EDUCATION_LEVEL',
  'COUNTRY',
] as const;
export type BeneficiaryCatalogCode = (typeof BENEFICIARY_CATALOG_CODES)[number];

export interface CatalogOption {
  value: string;
  label: string;
}

export interface BeneficiaryCatalogs {
  /** Catalog code → selectable options (value = item code, label = locale label). */
  options: Record<string, CatalogOption[]>;
  /** Resolve a stored item code to its locale label (falls back to the code). */
  labelOf: (code: BeneficiaryCatalogCode, value: string | null | undefined) => string;
  isLoading: boolean;
}

/**
 * Loads the beneficiary catalogs once (TanStack Query, shared cache) and exposes
 * locale-aware options + a code→label resolver. Used by the form (to populate
 * selects/radios), the list table and the detail summary (to render labels).
 */
export function useBeneficiaryCatalogs(): BeneficiaryCatalogs {
  const locale = useLocale();

  const query = useQuery({
    queryKey: ['beneficiary-catalogs'],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<Record<string, CatalogItemRow[]>> => {
      const catalogs = await listCatalogs();
      const wanted = catalogs.filter((c) =>
        (BENEFICIARY_CATALOG_CODES as readonly string[]).includes(c.code),
      );
      const byCode: Record<string, CatalogItemRow[]> = {};
      await Promise.all(
        wanted.map(async (c) => {
          byCode[c.code] = await listItems(c.id, { activeOnly: true });
        }),
      );
      return byCode;
    },
  });

  const data = query.data;

  const labelForItem = useMemo(
    () => (it: CatalogItemRow): string => it.labelTranslations?.[locale] ?? it.label ?? it.code,
    [locale],
  );

  const options = useMemo(() => {
    const out: Record<string, CatalogOption[]> = {};
    for (const [code, items] of Object.entries(data ?? {})) {
      out[code] = items.map((it) => ({ value: it.code, label: labelForItem(it) }));
    }
    return out;
  }, [data, labelForItem]);

  const labelOf = useMemo(
    () =>
      (code: BeneficiaryCatalogCode, value: string | null | undefined): string => {
        if (!value) return '';
        const item = (data?.[code] ?? []).find((i) => i.code === value);
        return item ? labelForItem(item) : value;
      },
    [data, labelForItem],
  );

  return { options, labelOf, isLoading: query.isLoading };
}
