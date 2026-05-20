'use client';

import { useTranslations } from 'next-intl';
import { Checkbox } from 'primereact/checkbox';
import { Message } from 'primereact/message';
import { ProgressSpinner } from 'primereact/progressspinner';
import type { RelationPath } from '@ga10/shared';
import { useAiRelations } from './useQueryBuilder';

interface RelationPathSelectorProps {
  selectedModels: string[];
  relations: RelationPath[];
  onChange: (relations: RelationPath[]) => void;
}

export function RelationPathSelector({
  selectedModels,
  relations,
  onChange,
}: RelationPathSelectorProps) {
  const t = useTranslations('reportDesigner.queryBuilder');

  // Trigger debounced AI relation paths suggestion
  const { data, isLoading } = useAiRelations(selectedModels);
  const paths: RelationPath[] = data?.paths || [];
  const isFallback = data?.isFallback || false;

  // Toggle relation path in selected relations list
  function handleTogglePath(path: RelationPath) {
    const exists = relations.some(
      (r) => r.length === path.length && r.every((val, i) => val === path[i])
    );

    if (exists) {
      onChange(
        relations.filter(
          (r) => !(r.length === path.length && r.every((val, i) => val === path[i]))
        )
      );
    } else {
      onChange([...relations, path]);
    }
  }

  const isSelected = (path: RelationPath) =>
    relations.some(
      (r) => r.length === path.length && r.every((val, i) => val === path[i])
    );

  if (selectedModels.length < 2) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3 border-t border-[var(--color-border)] pt-4 mt-1">
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-[14px] font-semibold text-[var(--color-fg)]">
          {t('relationsTitle')}
        </h3>
        <p className="m-0 text-[12px] text-[var(--color-muted)]">
          {t('relationsSubtitle')}
        </p>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-6 gap-2 border border-dashed border-[var(--color-border)] rounded-xl bg-[var(--color-surface)]">
          <ProgressSpinner style={{ width: '32px', height: '32px' }} strokeWidth="5" />
          <span className="text-[12px] text-[var(--color-muted)]">
            {t('loadingAiRelations')}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {isFallback && (
            <Message
              severity="warn"
              className="w-full text-start text-[12px]"
              content={
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold">{t('fallbackNoticeTitle')}</span>
                  <span>{t('fallbackNoticeDesc')}</span>
                </div>
              }
            />
          )}

          {paths.length === 0 ? (
            <div className="flex items-center justify-center py-6 border border-dashed border-[var(--color-border)] rounded-xl text-[var(--color-muted)] text-[12px]">
              {t('noRelationsFound')}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {paths.map((path, idx) => {
                const checked = isSelected(path);
                const pathId = `rel-path-${idx}`;

                return (
                  <button
                    key={path.join('-')}
                    type="button"
                    onClick={() => handleTogglePath(path)}
                    className="flex items-center justify-between w-full p-3 rounded-xl border text-left transition-colors outline-none hover:shadow-xs"
                    style={{
                      borderColor: checked
                        ? 'var(--color-primary)'
                        : 'var(--color-border)',
                      backgroundColor: checked
                        ? 'color-mix(in srgb, var(--color-primary) 3%, var(--color-bg))'
                        : 'var(--color-bg)',
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <Checkbox
                        inputId={pathId}
                        checked={checked}
                        onChange={() => handleTogglePath(path)}
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        {path.map((model, mIdx) => {
                          const modelLabel = t(`models.${model}`, {
                            defaultValue: model,
                          });
                          return (
                            <div
                              key={`${model}-${mIdx}`}
                              className="flex items-center gap-1.5"
                            >
                              <span
                                className="px-2 py-0.5 rounded text-[11px] font-medium"
                                style={{
                                  backgroundColor: 'var(--color-surface)',
                                  border: '1px solid var(--color-border)',
                                  color: 'var(--color-fg)',
                                }}
                              >
                                {modelLabel}
                              </span>
                              {mIdx < path.length - 1 && (
                                <i className="pi pi-angle-right text-[var(--color-muted)] text-[10px]" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <span className="text-[11px] text-[var(--color-muted)] pr-1 font-medium">
                      {checked ? t('relationIncluded') : t('relationExcluded')}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
