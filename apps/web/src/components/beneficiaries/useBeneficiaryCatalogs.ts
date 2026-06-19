'use client';

import { useMemo } from 'react';
import { useLocale } from 'next-intl';
import type { CatalogItemRow } from '@/lib/api/catalog';
import { useCatalogs } from '@/hooks/useCatalogs';

// The catalogs that drive the beneficiary form's dropdown/radio fields.
export const BENEFICIARY_CATALOG_CODES = [
  'GENDER',
  'GRADE_LEVEL',
  'CITY',
  'MARITAL_STATUS',
  'EDUCATION_LEVEL',
  'COUNTRY',
  'CASE_TYPE',
  'RISK_LEVEL',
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

  // Per-code, persisted, WS-invalidated catalog cache (see useCatalogs).
  const { byCode: data, isLoading } = useCatalogs(BENEFICIARY_CATALOG_CODES);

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

  return { options, labelOf, isLoading };
}
