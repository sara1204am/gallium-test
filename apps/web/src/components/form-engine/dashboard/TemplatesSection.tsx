'use client';

// Form Engine — Dashboard / Block C: "Start from a template".
//
// Faithful port of the prototype (tmp/form_engine/src/app.jsx): an uppercase H2
// "Start from a template" with a right-aligned caption, then a responsive grid
// of TemplateCards backed by `useTemplates()`. Picking a card clones the template
// into a new workbench form via `useSeedFromTemplate()` and routes to the editor.
//
// The server template rows carry name/slug/description/category/fieldCount but no
// icon/preview, so we derive a per-category icon + accent from a small map (with
// a neutral fallback) and render the card without preview chips.

import { useState, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { Toast } from 'primereact/toast';
import type { TemplateRow } from '@/lib/api/form-engine';
import { TemplateCard, type FormTemplate } from '../ui/TemplateCard';
import { useSeedFromTemplate } from '../hooks/useFormEngine';

export interface TemplatesSectionProps {
  templates: TemplateRow[];
  toastRef: RefObject<Toast | null>;
}

/** Per-category PrimeIcon + accent color, with a neutral fallback. */
const CATEGORY_STYLE: Record<string, { icon: string; color: string }> = {
  basics: { icon: 'user', color: '#4f46e5' },
  hr: { icon: 'briefcase', color: '#0f766e' },
  surveys: { icon: 'comment', color: '#be185d' },
  events: { icon: 'calendar', color: '#b45309' },
  operations: { icon: 'exclamation-triangle', color: '#dc2626' },
  health: { icon: 'heart', color: '#0284c7' },
  education: { icon: 'book', color: '#7c3aed' },
};
const DEFAULT_STYLE = { icon: 'file', color: '#4f46e5' };

function toFormTemplate(row: TemplateRow): FormTemplate {
  const slug = row.category?.slug ?? '';
  const style = CATEGORY_STYLE[slug] ?? DEFAULT_STYLE;
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    category: row.category?.name ?? 'General',
    fieldCount: row.fieldCount,
    icon: style.icon,
    color: style.color,
    preview: [],
  };
}

export function TemplatesSection({ templates, toastRef }: TemplatesSectionProps) {
  const t = useTranslations('formEngine.dashboard');
  const router = useRouter();
  const seed = useSeedFromTemplate();
  const [pendingId, setPendingId] = useState<string | null>(null);

  function handlePick(template: FormTemplate) {
    if (seed.isPending) return;
    setPendingId(template.id);
    seed.mutate(
      { templateId: template.id },
      {
        onSuccess: ({ workbenchFormId }) => {
          toastRef.current?.show({
            severity: 'success',
            summary: t('templateSeedSuccessTitle'),
            detail: t('templateSeedSuccessDetail', { name: template.name }),
            life: 3000,
          });
          router.push(
            `/admin/form-engine/editor/${encodeURIComponent(workbenchFormId)}`,
          );
        },
        onError: (err) => {
          setPendingId(null);
          toastRef.current?.show({
            severity: 'error',
            summary: t('templateSeedErrorTitle'),
            detail:
              err instanceof Error ? err.message : t('templateSeedErrorGeneric'),
            life: 5000,
          });
        },
      },
    );
  }

  return (
    <section>
      <div className="fe-dash-section-head">
        <h2>{t('templatesHeading')}</h2>
        <span className="fe-dash-section-spacer" />
        <span className="fe-dash-section-caption">{t('templatesCaption')}</span>
      </div>
      {templates.length === 0 ? (
        <p className="fe-dash-templates-empty">{t('templatesEmpty')}</p>
      ) : (
        <div
          className="fe-dash-templates-grid"
          aria-busy={seed.isPending || undefined}
        >
          {templates.map((row) => {
            const tpl = toFormTemplate(row);
            return (
              <TemplateCard
                key={tpl.id}
                template={tpl}
                onPick={pendingId ? undefined : handlePick}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
