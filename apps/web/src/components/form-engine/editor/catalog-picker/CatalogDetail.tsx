'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import type { FormEngineCatalogOption } from '@/lib/api/form-engine';
import { listItems as listSystemCatalogItems } from '@/lib/api/catalog';
import { systemItemsToOptions } from './helpers';
import { OptionsDisclosure } from './OptionsDisclosure';
import { RenderPreview } from './RenderPreview';
import { SegmentedRenderToggle } from './SegmentedRenderToggle';
import {
  EMPTY_PREVIEW,
  type CatalogPick,
  type PreviewDemoState,
  type RenderAs,
  type UnifiedCatalog,
} from './types';

export function CatalogDetail({
  catalog,
  defaultLanguage,
  fieldType,
  onPick,
}: {
  catalog: UnifiedCatalog | null;
  defaultLanguage: string;
  fieldType: RenderAs;
  onPick: (pick: CatalogPick) => void;
}) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  const [renderAs, setRenderAs] = useState<RenderAs>(fieldType);
  const [demo, setDemo] = useState<PreviewDemoState>(EMPTY_PREVIEW);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setRenderAs(fieldType);
  }, [fieldType, catalog?.rowKey]);

  // Reset the demo controls and collapse the disclosure when the user picks a
  // different catalog — the previously selected values do not apply to a new
  // option set.
  useEffect(() => {
    setDemo(EMPTY_PREVIEW);
    setShowAll(false);
  }, [catalog?.rowKey]);

  // Lazy-load system catalog items when the user selects a system row.
  const itemsQuery = useQuery({
    queryKey: ['catalogs', 'system', 'items', catalog?.id ?? ''],
    queryFn: () => listSystemCatalogItems(catalog!.id, { activeOnly: true }),
    enabled: catalog != null && catalog.source === 'system',
  });

  if (!catalog) {
    return (
      <aside className="fe-ed-cp-detail">
        <div className="fe-ed-empty" style={{ flex: 1 }}>
          <i className="pi pi-info-circle" aria-hidden />
          <span className="fe-ed-empty-text">{t('selectHint')}</span>
        </div>
      </aside>
    );
  }

  const options: FormEngineCatalogOption[] =
    catalog.options ??
    (itemsQuery.data ? systemItemsToOptions(itemsQuery.data) : []);

  const loadingOptions = catalog.source === 'system' && itemsQuery.isLoading;

  return (
    <aside className="fe-ed-cp-detail">
      <div className="fe-ed-cp-detail-head">
        <div className="fe-ed-cp-detail-title">
          {catalog.title || catalog.name}
        </div>
        {catalog.description && (
          <div className="fe-ed-cp-detail-desc">{catalog.description}</div>
        )}
      </div>

      <div className="fe-ed-cp-detail-section">
        <div className="fe-ed-cp-detail-section-head">
          <span className="fe-ed-cp-detail-section-title">
            {t('previewTitle')}
          </span>
          <SegmentedRenderToggle
            value={renderAs}
            onChange={setRenderAs}
            labels={{
              select: t('renderSelect'),
              multiselect: t('renderMulti'),
              radio: t('renderRadio'),
            }}
            ariaLabel={t('previewTitle')}
          />
        </div>
        <div className="fe-ed-cp-preview-box">
          {loadingOptions ? (
            <div className="fe-ed-empty" style={{ padding: 8 }}>
              <i className="pi pi-spinner pi-spin" aria-hidden />
              <span className="fe-ed-empty-text">{t('loading')}</span>
            </div>
          ) : (
            <RenderPreview
              options={options}
              renderAs={renderAs}
              defaultLanguage={defaultLanguage}
              demo={demo}
              onDemoChange={setDemo}
              selectPlaceholder={t('previewPlaceholderSelect')}
            />
          )}
        </div>
      </div>

      <div className="fe-ed-cp-detail-section is-list">
        <OptionsDisclosure
          options={options}
          defaultLanguage={defaultLanguage}
          open={showAll}
          onToggle={() => setShowAll((v) => !v)}
        />
      </div>

      <div className="fe-ed-cp-detail-footer">
        <Button
          type="button"
          label={t('use')}
          icon="pi pi-check"
          onClick={() => onPick({ code: catalog.code, name: catalog.name })}
        />
      </div>
    </aside>
  );
}
