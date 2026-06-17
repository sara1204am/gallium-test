'use client';
import { type Dispatch, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import type { CanvasElement, CanvasState, Datasource } from '@ga10/shared';
import type { CanvasAction } from '@/hooks/useReportCanvas';
import { LAYOUT_PRESETS, LAYOUT_CATEGORIES, type LayoutPreset, type PresetField } from '../presets/layout-presets';
import { LayoutThumbnail } from '../presets/LayoutThumbnail';

const DEFAULT_PRIMARY = '#2563eb';
// Own confirm group so this dialog targets ONLY our scoped <ConfirmDialog> below,
// not the bare app-wide ones (BugReporter, DesignerWorkspace) — otherwise an
// unscoped confirmDialog() renders in every mounted instance (two dialogs).
const LAYOUT_CONFIRM_GROUP = 'reports-layout-confirm';

interface Props {
  canvasState: CanvasState;
  dispatch: Dispatch<CanvasAction>;
  templateName: string;
  datasources?: Datasource[];
}

export function LayoutGalleryButton({ canvasState, dispatch, templateName, datasources }: Props) {
  const t = useTranslations('reports.designer.layoutGallery');
  const [visible, setVisible] = useState(false);
  const primaryColor = canvasState.theme?.primaryColor ?? DEFAULT_PRIMARY;

  // Real columns of the (sole) datasource, so data layouts use them instead of
  // injecting phantom columns the datasource doesn't have.
  const fields: PresetField[] = useMemo(() => {
    const ds = datasources?.[0];
    return (ds?.columns ?? [])
      .filter((c) => c.visible !== false)
      .map((c) => ({ field: c.key, header: c.label || c.key, type: c.type }));
  }, [datasources]);

  // Build each layout's elements once per (color, title, fields) so thumbnails are
  // stable and a click can reuse them. Rebuilt lazily only while the dialog can open.
  const built = useMemo(() => {
    const map = new Map<string, CanvasElement[]>();
    for (const p of LAYOUT_PRESETS) map.set(p.id, p.build({ primaryColor, title: templateName, fields }));
    return map;
  }, [primaryColor, templateName, fields]);

  function apply(preset: LayoutPreset) {
    const pageId = canvasState.selectedPageId;
    const page = canvasState.pages.find((p) => p.id === pageId) ?? canvasState.pages[0];
    if (!page) return;
    // Fresh build so the applied elements get new ids (independent of the thumbnail).
    const elements = preset.build({ primaryColor, title: templateName, fields });
    const run = () => {
      const pages = canvasState.pages.map((p) => (p.id === page.id ? { ...p, elements } : p));
      dispatch({
        type: 'REPLACE_CANVAS',
        canvas: { ...canvasState, pages, selectedPageId: page.id, selectedElementIds: [] },
      });
      setVisible(false);
    };
    if (page.elements.length > 0) {
      confirmDialog({
        group: LAYOUT_CONFIRM_GROUP,
        header: t('replaceTitle'),
        message: t('replaceMessage'),
        acceptLabel: t('replaceOk'),
        rejectLabel: t('replaceCancel'),
        accept: run,
      });
    } else {
      run();
    }
  }

  return (
    <>
      <ConfirmDialog group={LAYOUT_CONFIRM_GROUP} pt={{ root: { className: 'g-confirm' } }} />
      <Button
        type="button"
        size="small"
        text
        severity="secondary"
        icon="pi pi-th-large"
        style={{ width: 30, height: 30, padding: 0, flexShrink: 0 }}
        aria-label={t('button')}
        tooltip={t('button')}
        tooltipOptions={{ position: 'bottom' }}
        onClick={() => setVisible(true)}
      />
      <Dialog
        header={t('title')}
        visible={visible}
        onHide={() => setVisible(false)}
        modal
        dismissableMask
        style={{ width: 'min(900px, 94vw)' }}
        contentStyle={{ background: 'var(--color-surface, #f9fafb)' }}
      >
        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--color-muted, #6b7280)' }}>{t('subtitle')}</p>
        {LAYOUT_CATEGORIES.map((cat) => {
          const items = LAYOUT_PRESETS.filter((p) => p.category === cat.id);
          if (items.length === 0) return null;
          return (
            <section key={cat.id} style={{ marginBottom: 22 }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.4px', color: 'var(--color-muted, #6b7280)' }}>
                {t(cat.labelKey)}
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14 }}>
                {items.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => apply(p)}
                    className="ga10-layout-card"
                    style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 8, padding: 10,
                      background: 'var(--color-bg, #fff)', border: '1px solid var(--color-border, #e5e7eb)',
                      borderRadius: 10, cursor: 'pointer', textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--color-surface, #f9fafb)', borderRadius: 6, padding: 8 }}>
                      <LayoutThumbnail elements={built.get(p.id) ?? []} width={150} />
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-fg, #111827)' }}>{t(p.labelKey)}</div>
                      <div style={{ fontSize: 11, color: 'var(--color-muted, #6b7280)', lineHeight: 1.35 }}>{t(p.descKey)}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
        <style>{`
          .ga10-layout-card { transition: box-shadow .15s ease, transform .15s ease, border-color .15s ease; }
          .ga10-layout-card:hover { border-color: ${primaryColor}; box-shadow: 0 4px 14px rgba(0,0,0,.10); transform: translateY(-2px); }
          .ga10-layout-card:focus-visible { outline: none; border-color: ${primaryColor}; box-shadow: 0 0 0 3px ${primaryColor}33; }
        `}</style>
      </Dialog>
    </>
  );
}
