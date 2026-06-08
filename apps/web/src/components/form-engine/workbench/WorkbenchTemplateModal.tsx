'use client';

// Form Engine — Workbench "From template" modal.
//
// Larger PrimeReact `Dialog` (~720px) reached from the "+ Add form" dropdown.
// Lists the available templates as `TemplateCard`s (same atom as the Dashboard
// "Start from a template" section). Picking a card clones it into a new
// workbench form via `useSeedFromTemplate({ templateId, componentId })`, then
// toasts via the workbench's `Toast` ref and `router.push`-es to the editor at
// the seeded form's id.
//
// Wrapped in `.fe-scope` because PrimeReact portals dialogs to <body>; the FE
// tokens (`--fe-*`) wouldn't otherwise cascade into the grid.

import { useState, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import type { Toast } from 'primereact/toast';
import type { TemplateRow } from '@/lib/api/form-engine';
import { TemplateCard, type FormTemplate } from '../ui/TemplateCard';
import { useTemplates, useSeedFromTemplate } from '../hooks/useFormEngine';

export interface WorkbenchTemplateModalProps {
  visible: boolean;
  onHide: () => void;
  /** Component scope for the seeded form (`null` if the project has none). */
  componentId?: string | null;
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

export function WorkbenchTemplateModal({
  visible,
  onHide,
  componentId,
  toastRef,
}: WorkbenchTemplateModalProps) {
  const t = useTranslations('formEngine.workbench.templateDialog');
  const router = useRouter();
  const templatesQuery = useTemplates();
  const seed = useSeedFromTemplate();
  const [pendingId, setPendingId] = useState<string | null>(null);

  function handlePick(tpl: FormTemplate) {
    if (seed.isPending) return;
    setPendingId(tpl.id);
    seed.mutate(
      { templateId: tpl.id, componentId: componentId ?? null },
      {
        onSuccess: ({ workbenchFormId }) => {
          toastRef.current?.show({
            severity: 'success',
            detail: t('pickSuccess', { name: tpl.name }),
            life: 3000,
          });
          onHide();
          router.push(
            `/admin/form-engine/editor/${encodeURIComponent(workbenchFormId)}`,
          );
        },
        onError: (err) => {
          setPendingId(null);
          toastRef.current?.show({
            severity: 'error',
            detail: err instanceof Error ? err.message : t('pickError'),
            life: 5000,
          });
        },
      },
    );
  }

  const body = (() => {
    if (templatesQuery.isLoading) {
      return (
        <div className="fe-wb-template-dialog-state" role="status">
          <i className="pi pi-spinner pi-spin" aria-hidden />
          {t('loading')}
        </div>
      );
    }
    if (templatesQuery.isError) {
      return (
        <div className="fe-wb-template-dialog-state" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden />
          {t('loadError')}
        </div>
      );
    }
    const rows = templatesQuery.data ?? [];
    if (rows.length === 0) {
      return (
        <div className="fe-wb-template-dialog-state">
          <i className="pi pi-inbox" aria-hidden />
          {t('empty')}
        </div>
      );
    }
    return (
      <div
        className="fe-wb-template-dialog-grid"
        aria-busy={seed.isPending || undefined}
      >
        {rows.map((row) => {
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
    );
  })();

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={
        <div className="fe-wb-template-dialog-header">
          <span className="fe-wb-template-dialog-title">{t('title')}</span>
          <span className="fe-wb-template-dialog-subtitle">{t('subtitle')}</span>
        </div>
      }
      modal
      draggable={false}
      resizable={false}
      dismissableMask
      closeOnEscape
      className="fe-wb-template-dialog"
      style={{ width: 'min(720px, 96vw)' }}
    >
      <div className="fe-scope fe-wb-template-dialog-body">{body}</div>
    </Dialog>
  );
}
