'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { InputText } from 'primereact/inputtext';
import { useCatalogs } from '../../hooks/useFormEngine';
import { listCatalogs as listSystemCatalogs } from '@/lib/api/catalog';
import { projectCatalogCode } from './helpers';
import { CatalogGroup } from './CatalogGroup';
import { CatalogDetail } from './CatalogDetail';
import type { CatalogPick, RenderAs, UnifiedCatalog } from './types';

interface LibraryTabProps {
  componentId: string | null;
  defaultLanguage: string;
  currentCode: string | null;
  fieldType: RenderAs;
  onPick: (pick: CatalogPick) => void;
}

export function LibraryTab({
  componentId,
  defaultLanguage,
  currentCode,
  fieldType,
  onPick,
}: LibraryTabProps) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  const projectQuery = useCatalogs(componentId ?? undefined);
  const systemQuery = useQuery({
    queryKey: ['catalogs', 'system', 'list'],
    queryFn: listSystemCatalogs,
  });
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Project rows → unified, de-duplicated by `code` (project wins on collision).
  const projectRows: UnifiedCatalog[] = useMemo(() => {
    const list = projectQuery.data ?? [];
    return list.map((c) => ({
      rowKey: `project:${c.id}`,
      code: projectCatalogCode(c),
      id: c.id,
      name: c.name,
      description: c.description ?? '',
      title: c.title ?? null,
      optionCount: c.options.length,
      options: c.options,
      source: 'project',
    }));
  }, [projectQuery.data]);

  const systemRows: UnifiedCatalog[] = useMemo(() => {
    const list = systemQuery.data ?? [];
    const projectCodes = new Set(projectRows.map((r) => r.code));
    return list
      .filter((c) => !c.softDelete)
      .filter((c) => !projectCodes.has(c.code))
      .map((c) => ({
        rowKey: `system:${c.id}`,
        code: c.code,
        id: c.id,
        name: c.name ?? c.code,
        description: c.description ?? '',
        title: null,
        // System catalogs only return metadata here — options load lazily.
        optionCount: c._count?.items ?? 0,
        options: null,
        source: 'system',
      }));
  }, [systemQuery.data, projectRows]);

  // Seed the selection from `currentCode` once both sources have settled.
  useEffect(() => {
    if (selectedKey != null) return;
    const all = [...projectRows, ...systemRows];
    if (currentCode != null) {
      const match = all.find((r) => r.code === currentCode);
      if (match) {
        setSelectedKey(match.rowKey);
        return;
      }
    }
    const first = all[0];
    if (first) setSelectedKey(first.rowKey);
  }, [projectRows, systemRows, currentCode, selectedKey]);

  // Search-filter both groups by name.
  const { filteredProject, filteredSystem } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filt = (rows: UnifiedCatalog[]) =>
      q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
    return {
      filteredProject: filt(projectRows),
      filteredSystem: filt(systemRows),
    };
  }, [projectRows, systemRows, search]);

  const allFiltered = useMemo(
    () => [...filteredProject, ...filteredSystem],
    [filteredProject, filteredSystem],
  );

  const selected =
    allFiltered.find((r) => r.rowKey === selectedKey) ?? allFiltered[0] ?? null;

  const isLoading = projectQuery.isLoading || systemQuery.isLoading;
  const isError = projectQuery.isError && systemQuery.isError;
  const totalRows = projectRows.length + systemRows.length;

  if (isLoading) {
    return (
      <div className="fe-ed-empty" style={{ flex: 1 }}>
        <i className="pi pi-spinner pi-spin" aria-hidden />
        <span className="fe-ed-empty-text">{t('loading')}</span>
      </div>
    );
  }
  if (isError) {
    return (
      <div className="fe-ed-empty" style={{ flex: 1 }}>
        <i className="pi pi-exclamation-triangle" aria-hidden />
        <span className="fe-ed-empty-text">{t('loadError')}</span>
      </div>
    );
  }
  if (totalRows === 0) {
    return (
      <div className="fe-ed-empty" style={{ flex: 1 }}>
        <i className="pi pi-tag" aria-hidden />
        <span className="fe-ed-empty-text">{t('emptyLibrary')}</span>
      </div>
    );
  }

  return (
    <div className="fe-ed-cp-library">
      <div className="fe-ed-cp-search-bar">
        <div className="fe-ed-search" style={{ width: 320 }}>
          <i className="pi pi-search fe-ed-search-icon" aria-hidden />
          <InputText
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search')}
            aria-label={t('search')}
          />
        </div>
      </div>

      <div className="fe-ed-cp-split">
        <div
          className="fe-ed-cp-groups"
          role="listbox"
          aria-label={t('tabLibrary')}
        >
          {allFiltered.length === 0 && (
            <div className="fe-ed-empty">
              <i className="pi pi-search" aria-hidden />
              <span className="fe-ed-empty-text">{t('searchEmpty')}</span>
            </div>
          )}

          {filteredProject.length > 0 && (
            <CatalogGroup
              label={t('groupProject')}
              count={filteredProject.length}
              rows={filteredProject}
              selectedKey={selected?.rowKey ?? null}
              defaultLanguage={defaultLanguage}
              onSelect={setSelectedKey}
              onPick={onPick}
            />
          )}

          {filteredSystem.length > 0 && (
            <CatalogGroup
              label={t('groupSystem')}
              count={filteredSystem.length}
              rows={filteredSystem}
              selectedKey={selected?.rowKey ?? null}
              defaultLanguage={defaultLanguage}
              onSelect={setSelectedKey}
              onPick={onPick}
            />
          )}
        </div>

        <CatalogDetail
          catalog={selected}
          defaultLanguage={defaultLanguage}
          fieldType={fieldType}
          onPick={onPick}
        />
      </div>
    </div>
  );
}
