'use client';

import { useTranslations } from 'next-intl';
import type { ModelMeta } from '@ga10/shared';

interface ModelSelectorProps {
  schema: Record<string, ModelMeta>;
  selectedModels: string[];
  onChange: (models: string[]) => void;
}

export function ModelSelector({
  schema,
  selectedModels,
  onChange,
}: ModelSelectorProps) {
  const t = useTranslations('reportDesigner.queryBuilder');

  function handleToggle(modelName: string) {
    if (selectedModels.includes(modelName)) {
      // Prevent emptying selection entirely (must select at least one)
      if (selectedModels.length === 1) return;
      onChange(selectedModels.filter((m) => m !== modelName));
    } else {
      onChange([...selectedModels, modelName]);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-[14px] font-semibold text-[var(--color-fg)]">
          {t('selectModelsTitle')}
        </h3>
        <p className="m-0 text-[12px] text-[var(--color-muted)]">
          {t('selectModelsSubtitle')}
        </p>
      </div>

      <div
        className="grid gap-3 p-1"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}
      >
        {Object.entries(schema).map(([modelName, meta]) => {
          const isSelected = selectedModels.includes(modelName);
          const isPrimary = selectedModels[0] === modelName;
          const fieldsCount = Object.keys(meta.fields || {}).length;

          // Localized name or fallback
          const displayName = t(`models.${modelName}`, { defaultValue: modelName });
          const displayDesc = t(`models.${modelName}Desc`, {
            defaultValue: `${fieldsCount} fields`,
          });

          return (
            <button
              key={modelName}
              type="button"
              onClick={() => handleToggle(modelName)}
              className="group relative flex w-full flex-col gap-2 rounded-xl border p-4 text-left transition-all duration-200 outline-none hover:shadow-sm"
              style={{
                borderColor: isSelected
                  ? 'var(--color-primary)'
                  : 'var(--color-border)',
                backgroundColor: isSelected
                  ? 'color-mix(in srgb, var(--color-primary) 5%, var(--color-bg))'
                  : 'var(--color-bg)',
                transform: isSelected ? 'scale(1.02)' : 'none',
                zIndex: isSelected ? 2 : 1,
              }}
            >
              {isPrimary && isSelected && (
                <span className="absolute top-2 right-2 rounded bg-[var(--color-primary)] px-1.5 py-0.5 text-[9px] font-bold text-white uppercase tracking-wider z-10">
                  {t('primaryModelTag')}
                </span>
              )}

              <div className="flex items-center gap-2">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-lg border text-[14px] transition-colors"
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--color-primary)'
                      : 'var(--color-surface)',
                    color: isSelected ? 'white' : 'var(--color-muted)',
                    borderColor: isSelected
                      ? 'var(--color-primary)'
                      : 'var(--color-border)',
                  }}
                >
                  <i
                    className={`pi ${
                      modelName === 'beneficiary'
                        ? 'pi-users'
                        : modelName === 'office'
                          ? 'pi-building'
                          : modelName === 'dms'
                            ? 'pi-folder'
                            : 'pi-database'
                    }`}
                  />
                </div>
                <div className="flex flex-col">
                  <span className="text-[14px] font-semibold text-[var(--color-fg)]">
                    {displayName}
                  </span>
                  <span className="text-[11px] text-[var(--color-muted)]">
                    {displayDesc}
                  </span>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap gap-1">
                {Object.values(meta.fields || {})
                  .slice(0, 3)
                  .map((f) => (
                    <span
                      key={f.label}
                      className="rounded bg-[var(--color-surface)] px-1.5 py-0.5 text-[10px] text-[var(--color-muted)] border border-[var(--color-border)]"
                    >
                      {f.label}
                    </span>
                  ))}
                {fieldsCount > 3 && (
                  <span className="rounded bg-[var(--color-surface)] px-1.5 py-0.5 text-[10px] text-[var(--color-muted)] font-medium">
                    +{fieldsCount - 3}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
