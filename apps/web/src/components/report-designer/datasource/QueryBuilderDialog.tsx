'use client';

import { useState, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Toast } from 'primereact/toast';
import { ProgressSpinner } from 'primereact/progressspinner';
import type { RelationPath, QueryFilter } from '@ga10/shared';
import {
  useReportSchema,
  useQueryDefinition,
  useSaveQueryDefinition,
} from './useQueryBuilder';
import { ModelSelector } from './ModelSelector';
import { RelationPathSelector } from './RelationPathSelector';
import { ColumnPreview } from './ColumnPreview';

interface QueryBuilderDialogProps {
  visible: boolean;
  onHide: () => void;
  definitionId: string | null; // Null means create new
  /** Called after the custom query definition is saved. Receives the saved id,
   *  the data-source name, and the list of selected model names (for tags). */
  onConfirm: (id: string, name: string, models: string[]) => void;
}

export function QueryBuilderDialog({
  visible,
  onHide,
  definitionId,
  onConfirm,
}: QueryBuilderDialogProps) {
  const t = useTranslations('reportDesigner.queryBuilder');
  const toastRef = useRef<Toast>(null);

  // Form states
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [relations, setRelations] = useState<RelationPath[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [filters, setFilters] = useState<QueryFilter[]>([]);

  // Fetch schema
  const { data: schemaData, isLoading: isLoadingSchema } = useReportSchema();
  const schema = schemaData?.schema || {};

  // Fetch existing definition if editing
  const { data: existingDef, isLoading: isHydrating } = useQueryDefinition(
    definitionId
  );

  const saveMutation = useSaveQueryDefinition();

  // Reset form states on opening a new definition
  useEffect(() => {
    if (visible) {
      if (!definitionId) {
        setName('');
        setDescription('');
        setSelectedModels([]);
        setRelations([]);
        setColumns([]);
        setFilters([]);
      }
    }
  }, [visible, definitionId]);

  // Hydrate states when editing an existing definition
  useEffect(() => {
    if (visible && existingDef && definitionId) {
      setName(existingDef.name);
      setDescription(existingDef.description || '');
      setSelectedModels(existingDef.models || []);
      setRelations(existingDef.relations || []);
      setColumns(existingDef.columns || []);
      setFilters(existingDef.filters || []);
    }
  }, [visible, existingDef, definitionId]);

  // Auto-populate default columns when creating and selectedModels change
  useEffect(() => {
    if (definitionId || !visible) return;

    setColumns((prev) => {
      // Get all authorized fields for currently selected models
      const validFields: string[] = [];
      for (const modelName of selectedModels) {
        const meta = schema[modelName];
        if (!meta) continue;
        for (const fieldName of Object.keys(meta.fields || {})) {
          validFields.push(`${modelName}.${fieldName}`);
        }
      }

      // Filter previous columns that are still valid
      const kept = prev.filter((col) => validFields.includes(col));

      // For any newly selected models, add their first 3 fields by default
      const newModels = selectedModels.filter(
        (m) => !prev.some((col) => col.startsWith(`${m}.`))
      );

      const added: string[] = [];
      for (const modelName of newModels) {
        const meta = schema[modelName];
        if (!meta) continue;
        const fields = Object.keys(meta.fields || {}).slice(0, 3);
        for (const f of fields) {
          added.push(`${modelName}.${f}`);
        }
      }

      const next = [...kept, ...added];
      if (next.length === 0 && validFields.length > 0) {
        next.push(validFields[0] as string);
      }
      return next;
    });
  }, [selectedModels, schema, definitionId, visible]);

  // Handle selected models changes: filter relations that are no longer valid
  function handleModelsChange(nextModels: string[]) {
    setSelectedModels(nextModels);
    // Keep relations whose steps are completely contained in the selected models list
    setRelations((prev) =>
      prev.filter((path) => path.every((m) => nextModels.includes(m)))
    );
  }

  // Save changes
  async function handleSave() {
    if (!name.trim()) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('validationError'),
        detail: t('nameRequired'),
      });
      return;
    }

    if (selectedModels.length === 0) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('validationError'),
        detail: t('modelsRequired'),
      });
      return;
    }

    if (columns.length === 0) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('validationError'),
        detail: t('columnsRequired'),
      });
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      models: selectedModels,
      relations,
      columns,
      filters,
    };

    try {
      const saved = await saveMutation.mutateAsync({
        id: definitionId || undefined,
        definition: payload,
      });

      toastRef.current?.show({
        severity: 'success',
        summary: t('saveSuccess'),
        detail: definitionId ? t('updatedSuccess') : t('createdSuccess'),
      });

      // Let parents know definition is saved
      if (saved.id) {
        onConfirm(saved.id, saved.name, selectedModels);
      }
      onHide();
    } catch (err) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('saveError'),
        detail: (err as Error).message || t('saveErrorDesc'),
      });
    }
  }

  const isLoading = isLoadingSchema || (!!definitionId && isHydrating);

  const footer = (
    <div className="flex justify-end gap-2">
      <Button
        type="button"
        label={t('cancel')}
        icon="pi pi-times"
        onClick={onHide}
        text
        disabled={saveMutation.isPending}
      />
      <Button
        type="button"
        label={saveMutation.isPending ? t('saving') : t('confirm')}
        icon={saveMutation.isPending ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
        onClick={handleSave}
        disabled={saveMutation.isPending || isLoading}
        loading={saveMutation.isPending}
      />
    </div>
  );

  return (
    <AppDialog
      header={definitionId ? t('editTitle') : t('createTitle')}
      visible={visible}
      onHide={onHide}
      footer={footer}
      modal
      blockScroll
      style={{ width: '85vw', maxWidth: '1000px' }}
      className="p-fluid overflow-hidden"
    >
      <Toast ref={toastRef} />

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <ProgressSpinner style={{ width: '45px', height: '45px' }} strokeWidth="4" />
          <span className="text-[13px] text-[var(--color-muted)] font-medium">
            {t('loadingDetails')}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-4 pt-2 pr-1">
          {/* Section 1: Definition Info */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="qb-name" className="text-[12px] font-bold text-[var(--color-fg)]">
                {t('nameLabel')} <span className="text-[var(--color-danger)]">*</span>
              </label>
              <InputText
                id="qb-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('namePlaceholder')}
                className={!name.trim() ? 'p-invalid' : ''}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="qb-desc" className="text-[12px] font-bold text-[var(--color-fg)]">
                {t('descLabel')}
              </label>
              <InputTextarea
                id="qb-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('descPlaceholder')}
                rows={1}
                autoResize
              />
            </div>
          </div>

          {/* Section 2: Model Selector */}
          <ModelSelector
            schema={schema}
            selectedModels={selectedModels}
            onChange={handleModelsChange}
          />

          {/* Section 3: Relation Path Selector */}
          <RelationPathSelector
            selectedModels={selectedModels}
            relations={relations}
            onChange={setRelations}
          />

          {/* Section 4: Column Preview */}
          <ColumnPreview
            schema={schema}
            selectedModels={selectedModels}
            columns={columns}
            onChange={setColumns}
          />
        </div>
      )}
    </AppDialog>
  );
}
