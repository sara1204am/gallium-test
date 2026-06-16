import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { ModelMeta } from '@ga10/shared';

interface ColumnPreviewProps {
  schema: Record<string, ModelMeta>;
  selectedModels: string[];
  columns: string[]; // Ordered list of active column keys, e.g., ['beneficiary.firstName']
  onChange: (columns: string[]) => void;
}

export function ColumnPreview({
  schema,
  selectedModels,
  columns,
  onChange,
}: ColumnPreviewProps) {
  const t = useTranslations('reportDesigner.queryBuilder');

  // Collect all available fields for the currently selected models
  const allFields = useMemo(() => {
    const list: {
      key: string;
      model: string;
      field: string;
      label: string;
      dataType: string;
    }[] = [];

    for (const modelName of selectedModels) {
      const meta = schema[modelName];
      if (!meta) continue;

      for (const [fieldName, fieldMeta] of Object.entries(meta.fields || {})) {
        list.push({
          key: `${modelName}.${fieldName}`,
          model: modelName,
          field: fieldName,
          label: fieldMeta.label,
          dataType: fieldMeta.dataType,
        });
      }
    }
    return list;
  }, [schema, selectedModels]);

  // Separate active/visible columns and inactive ones
  const activeFields = useMemo(() => {
    // Map in the exact order of the columns state array
    return columns
      .map((key) => allFields.find((f) => f.key === key))
      .filter((f): f is typeof allFields[number] => !!f);
  }, [columns, allFields]);

  const inactiveFields = useMemo(() => {
    return allFields.filter((f) => !columns.includes(f.key));
  }, [allFields, columns]);

  // Reorder commands
  function handleMoveUp(index: number) {
    if (index === 0) return;
    const updated = [...columns];
    const temp = updated[index];
    updated[index] = updated[index - 1] as string;
    updated[index - 1] = temp as string;
    onChange(updated);
  }

  function handleMoveDown(index: number) {
    if (index === columns.length - 1) return;
    const updated = [...columns];
    const temp = updated[index];
    updated[index] = updated[index + 1] as string;
    updated[index + 1] = temp as string;
    onChange(updated);
  }

  // HTML5 Drag and Drop between lists and reordering using state-based stable drag tracking
  const [isActiveOver, setIsActiveOver] = useState(false);
  const [isAvailableOver, setIsAvailableOver] = useState(false);

  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [draggedSource, setDraggedSource] = useState<'active' | 'available' | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [hoveredActiveIndex, setHoveredActiveIndex] = useState<number | null>(null);
  const [hoveredPlacement, setHoveredPlacement] = useState<'above' | 'below' | null>(null);

  function handleDragStart(e: React.DragEvent, key: string, index: number | null) {
    const source = index !== null ? 'active' : 'available';
    setDraggedKey(key);
    setDraggedSource(source);
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', key);
  }

  function handleDragOverActiveContainer(e: React.DragEvent) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setIsActiveOver(true);
  }

  function handleDragOverActiveItem(e: React.DragEvent, index: number) {
    e.preventDefault();
    e.stopPropagation();
    if (!draggedKey) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relativeY = e.clientY - rect.top;
    const isAbove = relativeY < rect.height / 2;

    setHoveredActiveIndex(index);
    setHoveredPlacement(isAbove ? 'above' : 'below');
  }

  function handleDragOverAvailableContainer(e: React.DragEvent) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setIsAvailableOver(true);
  }

  function handleDropOnActive(e: React.DragEvent) {
    e.preventDefault();
    setIsActiveOver(false);

    const sourceKey = draggedKey;
    if (!sourceKey) return;

    let targetIndex = columns.length;
    if (hoveredActiveIndex !== null && hoveredPlacement !== null) {
      targetIndex = hoveredPlacement === 'above' ? hoveredActiveIndex : hoveredActiveIndex + 1;
    }

    const updated = [...columns];

    if (draggedSource === 'active' && draggedIndex !== null) {
      const originalIndex = draggedIndex;
      if (originalIndex === targetIndex || originalIndex === targetIndex - 1) {
        handleDragEnd();
        return;
      }

      const [item] = updated.splice(originalIndex, 1);
      let insertIndex = targetIndex;
      if (originalIndex < targetIndex) {
        insertIndex = targetIndex - 1;
      }

      if (item) {
        updated.splice(insertIndex, 0, item);
      }
    } else if (draggedSource === 'available') {
      if (!updated.includes(sourceKey)) {
        updated.splice(targetIndex, 0, sourceKey);
      }
    }

    onChange(updated);
    handleDragEnd();
  }

  function handleDropOnAvailable(e: React.DragEvent) {
    e.preventDefault();
    setIsAvailableOver(false);

    const sourceKey = draggedKey;
    if (!sourceKey) return;

    if (draggedSource === 'active') {
      if (columns.length > 1) {
        onChange(columns.filter((c) => c !== sourceKey));
      }
    }
    handleDragEnd();
  }

  function handleDragEnd() {
    setDraggedKey(null);
    setDraggedSource(null);
    setDraggedIndex(null);
    setHoveredActiveIndex(null);
    setHoveredPlacement(null);
    setIsActiveOver(false);
    setIsAvailableOver(false);
  }

  // Toggle field visibility (include/exclude)
  function handleToggleVisibility(key: string) {
    if (columns.includes(key)) {
      // Don't allow empty active columns
      if (columns.length === 1) return;
      onChange(columns.filter((c) => c !== key));
    } else {
      onChange([...columns, key]);
    }
  }

  function getTypeIcon(dataType: string): string {
    switch (dataType) {
      case 'string':
        return 'pi-align-left';
      case 'number':
        return 'pi-hashtag';
      case 'boolean':
        return 'pi-check-square';
      case 'date':
      case 'datetime':
        return 'pi-calendar';
      case 'currency':
        return 'pi-money-bill';
      case 'imageUrl':
        return 'pi-image';
      default:
        return 'pi-database';
    }
  }

  if (selectedModels.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3 border-t border-[var(--color-border)] pt-4 mt-1">
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-[14px] font-semibold text-[var(--color-fg)]">
          {t('columnsTitle')}
        </h3>
        <p className="m-0 text-[12px] text-[var(--color-muted)]">
          {t('columnsSubtitle')}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Left Side: Columns active and ordering */}
        <div
          onDragOver={handleDragOverActiveContainer}
          onDragLeave={() => setIsActiveOver(false)}
          onDrop={handleDropOnActive}
          className={`flex flex-col gap-2 rounded-xl border p-3 transition-all duration-200 ${
            isActiveOver
              ? 'border-[var(--color-primary)] bg-[color-mix(in srgb,var(--color-primary)_4%,var(--color-bg))] shadow-inner'
              : 'border-[var(--color-border)] bg-[var(--color-bg)]'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-2 mb-1">
            <span className="text-[12px] font-semibold text-[var(--color-fg)]">
              {t('activeColumns')} ({activeFields.length})
            </span>
            <span className="text-[10px] text-[var(--color-muted)]">
              {t('reorderHint')}
            </span>
          </div>

          {activeFields.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-[11px] text-[var(--color-muted)]">
              {t('noActiveColumns')}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 pr-1">
              {activeFields.map((col, idx) => {
                const modelLabel = t(`models.${col.model}`, {
                  defaultValue: col.model,
                });
                const showIndicatorAbove = hoveredActiveIndex === idx && hoveredPlacement === 'above';
                const showIndicatorBelow = hoveredActiveIndex === idx && hoveredPlacement === 'below';
                const dropIndicator = (
                  <div className="h-0.5 w-full bg-[var(--color-primary)] rounded my-0.5 animate-pulse animate-duration-1000" />
                );

                return (
                  <div key={col.key} className="flex flex-col">
                    {showIndicatorAbove && dropIndicator}
                    <div
                      draggable
                      onDragStart={(e) => handleDragStart(e, col.key, idx)}
                      onDragOver={(e) => handleDragOverActiveItem(e, idx)}
                      onDragEnd={handleDragEnd}
                      className={`flex items-center justify-between p-2 rounded-lg border text-[12px] cursor-grab active:cursor-grabbing hover:border-[var(--color-primary)] transition-all duration-150 select-none ${
                        draggedKey === col.key
                          ? 'opacity-40 border-dashed border-[var(--color-muted)] bg-[var(--color-bg)]'
                          : 'border-[var(--color-border)] bg-[var(--color-surface)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <i className="pi pi-bars text-[var(--color-muted)] text-[11px] cursor-grab shrink-0" aria-hidden />
                        <Button
                          type="button"
                          icon="pi pi-eye"
                          onClick={() => handleToggleVisibility(col.key)}
                          tooltip={t('hideColumn')}
                          tooltipOptions={{ position: 'top' }}
                          text
                          rounded
                          severity="secondary"
                          size="small"
                          className="p-1 h-6 w-6 shrink-0"
                        />
                        <i
                          className={`pi ${getTypeIcon(col.dataType)} text-[var(--color-muted)] text-[13px] shrink-0`}
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-[var(--color-fg)] truncate">
                            {col.label}
                          </span>
                          <span className="text-[10px] text-[var(--color-muted)] truncate">
                            {modelLabel} · {col.field}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          icon="pi pi-chevron-up"
                          onClick={() => handleMoveUp(idx)}
                          disabled={idx === 0}
                          text
                          rounded
                          severity="secondary"
                          className="p-1 h-6 w-6"
                        />
                        <Button
                          type="button"
                          icon="pi pi-chevron-down"
                          onClick={() => handleMoveDown(idx)}
                          disabled={idx === activeFields.length - 1}
                          text
                          rounded
                          severity="secondary"
                          className="p-1 h-6 w-6"
                        />
                      </div>
                    </div>
                    {showIndicatorBelow && dropIndicator}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Side: Available fields to add */}
        <div
          onDragOver={handleDragOverAvailableContainer}
          onDragLeave={() => setIsAvailableOver(false)}
          onDrop={handleDropOnAvailable}
          className={`flex flex-col gap-2 rounded-xl border p-3 transition-all duration-200 ${
            isAvailableOver
              ? 'border-[var(--color-primary)] bg-[color-mix(in srgb,var(--color-primary)_4%,var(--color-bg))] shadow-inner'
              : 'border-[var(--color-border)] bg-[var(--color-bg)]'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-2 mb-1">
            <span className="text-[12px] font-semibold text-[var(--color-fg)]">
              {t('availableColumns')} ({inactiveFields.length})
            </span>
          </div>

          {inactiveFields.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-[11px] text-[var(--color-muted)]">
              {t('allColumnsActive')}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 pr-1">
              {inactiveFields.map((col) => {
                const modelLabel = t(`models.${col.model}`, {
                  defaultValue: col.model,
                });
                return (
                  <div
                    key={col.key}
                    draggable
                    onDragStart={(e) => handleDragStart(e, col.key, null)}
                    onDragEnd={handleDragEnd}
                    className={`flex items-center justify-between p-2 rounded-lg border text-[12px] cursor-grab active:cursor-grabbing hover:border-[var(--color-primary)] transition-all duration-150 select-none ${
                      draggedKey === col.key
                        ? 'opacity-40 border-dashed border-[var(--color-muted)] bg-[var(--color-bg)]'
                        : 'border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <i className="pi pi-bars text-[var(--color-muted)] text-[11px] cursor-grab shrink-0" aria-hidden />
                      <Button
                        type="button"
                        icon="pi pi-eye-slash"
                        onClick={() => handleToggleVisibility(col.key)}
                        tooltip={t('showColumn')}
                        tooltipOptions={{ position: 'top' }}
                        text
                        rounded
                        severity="secondary"
                        size="small"
                        className="p-1 h-6 w-6 shrink-0"
                      />
                      <i
                        className={`pi ${getTypeIcon(col.dataType)} text-[var(--color-muted)] text-[13px] shrink-0`}
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="font-medium text-[var(--color-fg)] truncate">
                          {col.label}
                        </span>
                        <span className="text-[10px] text-[var(--color-muted)] truncate">
                          {modelLabel} · {col.field}
                        </span>
                      </div>
                    </div>

                    <Button
                      type="button"
                      icon="pi pi-plus"
                      onClick={() => handleToggleVisibility(col.key)}
                      text
                      rounded
                      size="small"
                      className="p-1 h-6 w-6 shrink-0"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
