'use client';

/**
 * CatalogEditor — full master-detail catalog editor.
 * Left panel: CatalogList. Right panel: CatalogOptionEditor.
 * Data via TanStack Query against /api/form-engine/catalogs.
 */

import { useState, useCallback, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Controller } from 'react-hook-form';
import { CatalogList } from './CatalogList';
import { CatalogOptionEditor } from './CatalogOptionEditor';
import type { FormEngineCatalog, CatalogOption } from '@ga10/shared';
import {
  listCatalogs,
  createCatalog,
  updateCatalog,
  deleteCatalog,
  translateCatalogOptions,
} from '@/lib/api/form-engine';

// ─── helpers ─────────────────────────────────────────────────────────────────

type UsedAsKey = 'dropdown' | 'list' | 'mixed' | 'unused';

interface UsedAsBadge {
  key: UsedAsKey;
  label: string;
}

function catalogDisplayTitle(cat: FormEngineCatalog): string {
  if (!cat) return '';
  if (cat.title && cat.title.trim()) return cat.title.trim();
  return cat.name;
}

// ─── New/edit catalog form schema ────────────────────────────────────────────

const catalogFormSchema = z.object({
  name: z.string().min(1),
  title: z.string().optional(),
  description: z.string().optional(),
  note: z.string().optional(),
});
type CatalogFormValues = z.infer<typeof catalogFormSchema>;

interface CatalogDialogProps {
  open: boolean;
  defaultValues?: Partial<CatalogFormValues>;
  title: string;
  onSave: (values: CatalogFormValues) => Promise<void>;
  onClose: () => void;
}

function CatalogDialog({ open, defaultValues, title, onSave, onClose }: CatalogDialogProps) {
  const t = useTranslations('formEngine.catalogs');
  const tCommon = useTranslations('common');
  const { control, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CatalogFormValues>({
    resolver: zodResolver(catalogFormSchema),
    defaultValues: defaultValues ?? { name: '', title: '', description: '', note: '' },
  });

  const handleClose = () => { reset(); onClose(); };

  return (
    <Dialog
      header={title}
      visible={open}
      onHide={handleClose}
      className="w-full max-w-md"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="rounded px-4 py-2 text-sm border border-[var(--color-border)] hover:bg-[var(--color-hover)]"
          >
            {tCommon('cancel')}
          </button>
          <button
            form="catalog-dialog-form"
            type="submit"
            disabled={isSubmitting}
            className="rounded px-4 py-2 text-sm bg-[var(--color-primary)] text-[var(--color-primary-fg)] font-medium disabled:opacity-50"
          >
            {tCommon('save')}
          </button>
        </div>
      }
    >
      <form
        id="catalog-dialog-form"
        onSubmit={handleSubmit(async (vals) => { await onSave(vals); reset(); onClose(); })}
        className="flex flex-col gap-4"
      >
        <div>
          <label className="block text-sm font-medium mb-1">{t('catalogName')} *</label>
          <Controller
            name="name"
            control={control}
            render={({ field }) => (
              <InputText {...field} className="w-full" invalid={!!errors.name} />
            )}
          />
          {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name.message}</p>}
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('displayTitle')}</label>
          <Controller
            name="title"
            control={control}
            render={({ field }) => <InputText {...field} className="w-full" />}
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('description')}</label>
          <Controller
            name="description"
            control={control}
            render={({ field }) => <InputTextarea {...field} className="w-full" rows={2} />}
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">{t('notes')}</label>
          <Controller
            name="note"
            control={control}
            render={({ field }) => <InputTextarea {...field} className="w-full" rows={3} />}
          />
        </div>
      </form>
    </Dialog>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export interface CatalogEditorProps {
  componentId?: string;
  projectLanguages: string[];
}

export function CatalogEditor({ componentId, projectLanguages }: CatalogEditorProps) {
  const t = useTranslations('formEngine.catalogs');
  const qc = useQueryClient();

  // Server state
  const {
    data: catalogs = [],
    isLoading,
    error,
  } = useQuery<FormEngineCatalog[]>({
    queryKey: ['form-engine', 'catalogs', componentId],
    queryFn: () => listCatalogs(componentId),
  });

  // Local UI state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeLang, setActiveLang] = useState<string>(projectLanguages[0] ?? 'en');
  const [editableFilter, setEditableFilter] = useState<'all' | 'editable' | 'locked'>('all');
  const [usedAsFilter, setUsedAsFilter] = useState<'all' | 'dropdown' | 'list' | 'mixed' | 'unused'>('all');
  const [isTranslating, setIsTranslating] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogCat, setEditDialogCat] = useState<FormEngineCatalog | null>(null);

  const selectedCatalog = useMemo(
    () => catalogs.find((c) => c.id === selectedId) ?? null,
    [catalogs, selectedId],
  );

  // --- Usage classification ---
  // FOLLOW-UP: a real "used-as" badge needs a workbench-form field scan
  // (listWorkbenchForms + per-field `catalogRef` count). Until that usage
  // cache exists every catalog reports `unused`.
  const usedAs = useCallback((_cat: FormEngineCatalog): UsedAsBadge => {
    return { key: 'unused', label: t('usedAsUnused') };
  }, [t]);

  // --- Filtered + sorted catalog list ---
  const filteredCatalogs = useMemo(() => {
    let list = catalogs;
    if (editableFilter === 'editable') list = list.filter((c) => c.editable !== false);
    else if (editableFilter === 'locked') list = list.filter((c) => c.editable === false);
    if (usedAsFilter !== 'all') list = list.filter((c) => usedAs(c).key === usedAsFilter);
    return [...list].sort((a, b) =>
      catalogDisplayTitle(a).localeCompare(catalogDisplayTitle(b)),
    );
  }, [catalogs, editableFilter, usedAsFilter, usedAs]);

  // --- Mutations ---
  const createMutation = useMutation({
    mutationFn: (vals: CatalogFormValues) =>
      createCatalog({
        name: vals.name,
        title: vals.title ?? null,
        description: vals.description ?? '',
        note: vals.note ?? null,
        options: [],
        aliases: [],
        editable: true,
        uid: null,
        projectId: '',
        componentId: componentId ?? null,
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['form-engine', 'catalogs'] });
      setSelectedId(created.id);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Parameters<typeof updateCatalog>[1] }) =>
      updateCatalog(id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['form-engine', 'catalogs'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCatalog(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['form-engine', 'catalogs'] });
      setSelectedId(null);
    },
  });

  // --- Option handlers (optimistic local + persist) ---
  const saveOptions = useCallback(
    (cat: FormEngineCatalog, options: CatalogOption[]) => {
      updateMutation.mutate({ id: cat.id, body: { options } });
    },
    [updateMutation],
  );

  const handleAddOption = useCallback(() => {
    if (!selectedCatalog) return;
    const labelObj: Record<string, string> = {};
    projectLanguages.forEach((l) => { labelObj[l] = ''; });
    const newOptions: CatalogOption[] = [
      ...selectedCatalog.options,
      { value: 'opt_' + Date.now().toString(36), label: labelObj, uid: '' },
    ];
    qc.setQueryData<FormEngineCatalog[]>(
      ['form-engine', 'catalogs', componentId],
      (prev) => prev?.map((c) => c.id === selectedCatalog.id ? { ...c, options: newOptions } : c) ?? prev,
    );
    saveOptions(selectedCatalog, newOptions);
  }, [selectedCatalog, projectLanguages, qc, componentId, saveOptions]);

  const handleRemoveOption = useCallback(
    (index: number) => {
      if (!selectedCatalog) return;
      const newOptions = selectedCatalog.options.filter((_, i) => i !== index);
      qc.setQueryData<FormEngineCatalog[]>(
        ['form-engine', 'catalogs', componentId],
        (prev) => prev?.map((c) => c.id === selectedCatalog.id ? { ...c, options: newOptions } : c) ?? prev,
      );
      saveOptions(selectedCatalog, newOptions);
    },
    [selectedCatalog, qc, componentId, saveOptions],
  );

  const handleUpdateOptionValue = useCallback(
    (index: number, value: string) => {
      if (!selectedCatalog) return;
      const newOptions = selectedCatalog.options.map((o, i) =>
        i === index ? { ...o, value } : o,
      );
      qc.setQueryData<FormEngineCatalog[]>(
        ['form-engine', 'catalogs', componentId],
        (prev) => prev?.map((c) => c.id === selectedCatalog.id ? { ...c, options: newOptions } : c) ?? prev,
      );
      saveOptions(selectedCatalog, newOptions);
    },
    [selectedCatalog, qc, componentId, saveOptions],
  );

  const handleUpdateOptionLabelByLang = useCallback(
    (index: number, lang: string, value: string) => {
      if (!selectedCatalog) return;
      const newOptions = selectedCatalog.options.map((o, i) => {
        if (i !== index) return o;
        const existing = typeof o.label === 'object' && o.label !== null
          ? (o.label as Record<string, string>)
          : {};
        return { ...o, label: { ...existing, [lang]: value } };
      });
      qc.setQueryData<FormEngineCatalog[]>(
        ['form-engine', 'catalogs', componentId],
        (prev) => prev?.map((c) => c.id === selectedCatalog.id ? { ...c, options: newOptions } : c) ?? prev,
      );
      saveOptions(selectedCatalog, newOptions);
    },
    [selectedCatalog, qc, componentId, saveOptions],
  );

  const handleMoveOption = useCallback(
    (index: number, direction: -1 | 1) => {
      if (!selectedCatalog) return;
      const opts = [...selectedCatalog.options];
      const newIdx = index + direction;
      if (newIdx < 0 || newIdx >= opts.length) return;
      const a = opts[index];
      const b = opts[newIdx];
      if (!a || !b) return;
      opts[index] = b;
      opts[newIdx] = a;
      qc.setQueryData<FormEngineCatalog[]>(
        ['form-engine', 'catalogs', componentId],
        (prev) => prev?.map((c) => c.id === selectedCatalog.id ? { ...c, options: opts } : c) ?? prev,
      );
      saveOptions(selectedCatalog, opts);
    },
    [selectedCatalog, qc, componentId, saveOptions],
  );

  const handleTranslateAll = useCallback(async () => {
    if (!selectedCatalog) return;
    const langs = projectLanguages;
    if (langs.length < 2) return;
    const primary = langs[0]!;
    const others = langs.slice(1);

    const getLabel = (opt: CatalogOption, lang: string): string => {
      if (!opt.label) return '';
      if (typeof opt.label === 'string') return opt.label;
      return (opt.label as Record<string, string>)[lang] ?? '';
    };

    const todo = selectedCatalog.options
      .map((opt, index) => {
        const primaryText = getLabel(opt, primary).trim();
        if (!primaryText) return null;
        const missing = others.filter((l) => !getLabel(opt, l).trim());
        if (missing.length === 0) return null;
        return { index, text: primaryText, langs: missing };
      })
      .filter(Boolean) as { index: number; text: string; langs: string[] }[];

    if (todo.length === 0) return;
    setIsTranslating(true);
    try {
      for (const item of todo) {
        const resp = await translateCatalogOptions({
          text: item.text,
          sourceLang: primary,
          targetLangs: item.langs,
          context: 'catalog choice option label (short, single phrase)',
        });
        for (const lang of item.langs) {
          if (resp.translations[lang]) {
            handleUpdateOptionLabelByLang(item.index, lang, resp.translations[lang]);
          }
        }
      }
    } finally {
      setIsTranslating(false);
    }
  }, [selectedCatalog, projectLanguages, handleUpdateOptionLabelByLang]);

  const handleDeleteCatalog = useCallback(async () => {
    if (!selectedCatalog) return;
    if (!confirm(t('deleteCatalogConfirm', { name: catalogDisplayTitle(selectedCatalog) }))) return;
    deleteMutation.mutate(selectedCatalog.id);
  }, [selectedCatalog, deleteMutation, t]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-sm text-[var(--color-muted)]">
        {t('loading')}
      </div>
    );
  }

  if (error) {
    return (
      <div className="px-4 py-8 text-center text-sm text-red-600">
        {t('loadError')}
      </div>
    );
  }

  return (
    <div className="flex h-full overflow-hidden rounded-lg border border-[var(--color-border)]">
      {/* Left: catalog list */}
      <div className="w-72 shrink-0">
        <CatalogList
          catalogs={filteredCatalogs}
          selectedId={selectedId}
          onSelect={(c) => setSelectedId(c.id)}
          usedAs={usedAs}
          displayTitle={catalogDisplayTitle}
          editableFilter={editableFilter}
          usedAsFilter={usedAsFilter}
          onEditableFilterChange={setEditableFilter}
          onUsedAsFilterChange={setUsedAsFilter}
          onCreateCatalog={() => setCreateDialogOpen(true)}
        />
      </div>

      {/* Right: option editor */}
      <div className="flex-1 overflow-hidden">
        {selectedCatalog ? (
          <div className="flex flex-col h-full">
            {/* Catalog toolbar */}
            <div className="flex items-center gap-2 px-4 py-2 border-b border-[var(--color-border)] bg-[var(--color-surface-2,var(--color-surface))]">
              <span className="text-xs text-[var(--color-muted)]">
                {t('catalogUid')}: <code className="font-mono">{selectedCatalog.uid}</code>
              </span>
              <div className="ms-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditDialogCat(selectedCatalog)}
                  className="rounded border border-[var(--color-border)] px-2 py-1 text-xs hover:bg-[var(--color-hover)]"
                >
                  {t('editMeta')}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteCatalog}
                  className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                >
                  {t('delete')}
                </button>
              </div>
            </div>
            <CatalogOptionEditor
              catalog={selectedCatalog}
              activeLang={activeLang}
              projectLanguages={projectLanguages}
              onAddOption={handleAddOption}
              onRemoveOption={handleRemoveOption}
              onUpdateOptionValue={handleUpdateOptionValue}
              onUpdateOptionLabelByLang={handleUpdateOptionLabelByLang}
              onMoveOption={handleMoveOption}
              onTranslateAll={handleTranslateAll}
              isTranslating={isTranslating}
              onActiveLangChange={setActiveLang}
            />
          </div>
        ) : (
          <div className="flex items-center justify-center h-full text-sm text-[var(--color-muted)]">
            {t('selectCatalogPrompt')}
          </div>
        )}
      </div>

      {/* Create dialog */}
      <CatalogDialog
        open={createDialogOpen}
        title={t('newCatalog')}
        onSave={async (vals) => { await createMutation.mutateAsync(vals); }}
        onClose={() => setCreateDialogOpen(false)}
      />

      {/* Edit dialog */}
      {editDialogCat && (
        <CatalogDialog
          open={true}
          title={t('editCatalog')}
          defaultValues={{
            name: editDialogCat.name,
            title: editDialogCat.title ?? '',
            description: editDialogCat.description ?? '',
            note: editDialogCat.note ?? '',
          }}
          onSave={async (vals) => {
            await updateMutation.mutateAsync({
              id: editDialogCat.id,
              body: {
                name: vals.name,
                title: vals.title || null,
                description: vals.description ?? '',
                note: vals.note || null,
              },
            });
            setEditDialogCat(null);
          }}
          onClose={() => setEditDialogCat(null)}
        />
      )}
    </div>
  );
}
