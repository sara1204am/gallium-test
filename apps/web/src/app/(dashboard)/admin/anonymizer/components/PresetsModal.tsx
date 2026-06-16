'use client';

// Anonymizer — Presets modal (v2: faker-rule based).
//
// Centered dialog with two sections:
//   1. System presets (10 read-only entries from ANONYMIZER_SYSTEM_PRESETS).
//   2. Custom presets (DB-backed via anonymizer_preset).
//
// Each row exposes a live preview (GET /presets/preview?rule=…) and two
// primary actions: "Use" (returns a single AnonymizerFieldRule to the parent)
// and "Customize and save as new" (preloads the editor with the rule).
// Custom rows also have edit + delete.

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppDialog } from '@/components/ui/AppDialog';
import {
  ANONYMIZER_SYSTEM_PRESETS,
  systemPresetI18nId,
  type AnonymizerPreset,
  type AnonymizerSystemPreset,
} from '@ga10/shared/types/anonymizer';
import {
  createAnonymizerPreset,
  deleteAnonymizerPreset,
  listAnonymizerPresets,
  previewAnonymizerPresetRule,
  updateAnonymizerPreset,
} from '@/lib/api/anonymizer';
import { useToast } from '@/context/ToastContext';

const PRESETS_QUERY_KEY = ['anonymizer', 'presets'] as const;

interface Props {
  visible: boolean;
  onHide: () => void;
  /** Called when the user picks a preset via "Use". The parent interprets
   *  the kind + presetId and applies it to the active field selection. */
  onUse: (rule: { kind: 'system' | 'custom'; presetId?: string; name: string }) => void;
}

interface DraftPreset {
  name: string;
  description: string;
  rule: string;
  icon: string;
}

function emptyDraft(): DraftPreset {
  return { name: '', description: '', rule: 'string.uuid', icon: 'pi-bookmark' };
}

export function PresetsModal({ visible, onHide, onUse }: Props): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const toast = useToast();
  const qc = useQueryClient();

  const presetsQuery = useQuery({
    queryKey: PRESETS_QUERY_KEY,
    queryFn: () => listAnonymizerPresets(),
    enabled: visible,
  });

  const createMut = useMutation({
    mutationFn: (input: { name: string; description?: string; rule: string; icon?: string }) =>
      createAnonymizerPreset(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PRESETS_QUERY_KEY });
      toast.success(t('presets.toast.createdTitle'), t('presets.toast.createdBody'));
    },
    onError: () => toast.error(t('presets.toast.errorTitle'), t('presets.toast.errorBody')),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { name?: string; description?: string | null; rule?: string; icon?: string | null } }) =>
      updateAnonymizerPreset(id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PRESETS_QUERY_KEY });
      toast.success(t('presets.toast.updatedTitle'));
    },
    onError: () => toast.error(t('presets.toast.errorTitle'), t('presets.toast.errorBody')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteAnonymizerPreset(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PRESETS_QUERY_KEY });
      toast.info(t('presets.toast.deletedTitle'));
    },
    onError: () => toast.error(t('presets.toast.errorTitle'), t('presets.toast.errorBody')),
  });

  const [editor, setEditor] = useState<{ mode: 'create' | 'edit'; preset?: AnonymizerPreset; seedRule?: string; draft: DraftPreset } | null>(null);

  const openCreate = (seedRule?: string) =>
    setEditor({ mode: 'create', seedRule, draft: { ...emptyDraft(), rule: seedRule ?? 'string.uuid' } });
  const openEdit = (preset: AnonymizerPreset) =>
    setEditor({ mode: 'edit', preset, draft: { name: preset.name, description: preset.description ?? '', rule: preset.rule, icon: preset.icon ?? 'pi-bookmark' } });
  const cancelEditor = () => setEditor(null);

  const submitEditor = () => {
    if (!editor) return;
    const { draft, mode } = editor;
    if (draft.name.trim().length === 0) {
      toast.warn(t('presets.toast.nameRequired'));
      return;
    }
    if (draft.rule.trim().length === 0) {
      toast.warn(t('presets.toast.ruleRequired'));
      return;
    }
    if (mode === 'create') {
      createMut.mutate(
        {
          name: draft.name.trim(),
          description: draft.description.trim() || undefined,
          rule: draft.rule.trim(),
          icon: draft.icon.trim() || undefined,
        },
        { onSuccess: () => setEditor(null) },
      );
    } else if (editor.preset) {
      updateMut.mutate(
        {
          id: editor.preset.id,
          patch: {
            name: draft.name.trim(),
            description: draft.description.trim() || null,
            rule: draft.rule.trim(),
            icon: draft.icon.trim() || null,
          },
        },
        { onSuccess: () => setEditor(null) },
      );
    }
  };

  const applySystem = (p: AnonymizerSystemPreset) => {
    onUse({ kind: 'system', presetId: p.id, name: t(`presets.system.${systemPresetI18nId(p.id)}.name`) });
    onHide();
  };
  const applyCustom = (p: AnonymizerPreset) => {
    onUse({ kind: 'custom', presetId: p.id, name: p.name });
    onHide();
  };

  return (
    <AppDialog
      visible={visible}
      onHide={onHide}
      header={t('presets.title')}
      modal
      style={{ width: 760, maxWidth: '95vw' }}
      data-testid="presets-modal"
    >
      <div className="az" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* ── System presets ─────────────────────────────────────────────── */}
        <section>
          <h4 className="card__title" style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', marginBottom: 10 }}>
            {t('presets.systemHeader')}
          </h4>
          <div className="stack" style={{ gap: 8 }}>
            {ANONYMIZER_SYSTEM_PRESETS.map((p) => (
              <PresetSystemRow
                key={p.id}
                preset={p}
                name={t(`presets.system.${systemPresetI18nId(p.id)}.name`)}
                description={t(`presets.system.${systemPresetI18nId(p.id)}.description`)}
                onUse={() => applySystem(p)}
                onCustomize={() => openCreate(p.rule)}
              />
            ))}
          </div>
        </section>

        {/* ── Custom presets ─────────────────────────────────────────────── */}
        <section>
          <div className="row row--between" style={{ marginBottom: 10 }}>
            <h4 className="card__title" style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)' }}>
              {t('presets.customHeader')}
            </h4>
            <button
              type="button"
              className="btn btn--outline btn--sm"
              data-testid="preset-new-btn"
              onClick={() => openCreate()}
              disabled={editor?.mode === 'create'}
            >
              <i className="pi pi-plus" />
              {t('presets.new')}
            </button>
          </div>

          {presetsQuery.isLoading && (
            <div className="muted" style={{ padding: 18, textAlign: 'center', fontSize: 13 }}>
              {t('presets.loading')}
            </div>
          )}

          {!presetsQuery.isLoading && (presetsQuery.data?.custom.length ?? 0) === 0 && editor?.mode !== 'create' && (
            <div className="empty" style={{ padding: '28px 16px', border: '1px dashed var(--border)', borderRadius: 8 }}>
              <i className="pi pi-bookmark empty__icon" style={{ width: 44, height: 44, fontSize: 20 }} />
              <p className="empty__msg" style={{ fontSize: 13 }}>{t('presets.empty')}</p>
            </div>
          )}

          <div className="stack" style={{ gap: 8 }}>
            {(presetsQuery.data?.custom ?? []).map((preset) => (
              <PresetCustomRow
                key={preset.id}
                preset={preset}
                onUse={() => applyCustom(preset)}
                onEdit={() => openEdit(preset)}
                onDelete={() => {
                  if (window.confirm(t('presets.confirmDelete', { name: preset.name }))) {
                    deleteMut.mutate(preset.id);
                  }
                }}
                deleting={deleteMut.isPending}
              />
            ))}
          </div>
        </section>

        {/* ── Editor (create / edit) ─────────────────────────────────────── */}
        {editor && (
          <EditorPanel
            mode={editor.mode}
            draft={editor.draft}
            setDraft={(d) => setEditor({ ...editor, draft: d })}
            submitting={createMut.isPending || updateMut.isPending}
            onSubmit={submitEditor}
            onCancel={cancelEditor}
          />
        )}
      </div>
    </AppDialog>
  );
}

function PresetSystemRow({
  preset,
  name,
  description,
  onUse,
  onCustomize,
}: {
  preset: AnonymizerSystemPreset;
  name: string;
  description: string;
  onUse: () => void;
  onCustomize: () => void;
}): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);

  const onHover = () => {
    setLoading(true);
    setPreviewError(false);
    previewAnonymizerPresetRule(preset.rule)
      .then((r) => setPreview(r.value))
      .catch(() => { setPreview(null); setPreviewError(true); })
      .finally(() => setLoading(false));
  };

  return (
    <div className="preset-row" data-testid={`preset-system-${preset.id}`} onMouseEnter={onHover}>
      <div className="preset-row__icon"><i className={`pi ${preset.icon}`} /></div>
      <div className="preset-row__body">
        <div className="preset-row__name">{name}</div>
        <div className="preset-row__desc">{description}</div>
      </div>
      <div className="preset-row__preview" data-testid={`preset-system-preview-${preset.id}`}>
        {loading ? <i className="pi pi-spinner pi-spin" /> : preview ? <code>{preview}</code> : previewError ? <i className="pi pi-exclamation-triangle" role="img" title={t('presets.previewError')} aria-label={t('presets.previewError')} /> : '—'}
      </div>
      <div className="preset-row__actions">
        <button type="button" className="btn btn--ghost btn--sm" data-testid={`preset-customize-${preset.id}`} onClick={onCustomize} title={t('presets.customize')}>
          <i className="pi pi-copy" />
        </button>
        <button type="button" className="btn btn--primary btn--sm" data-testid={`preset-apply-${preset.id}`} onClick={onUse}>
          <i className="pi pi-check" />
          {t('presets.use')}
        </button>
      </div>
    </div>
  );
}

function PresetCustomRow({
  preset,
  onUse,
  onEdit,
  onDelete,
  deleting,
}: {
  preset: AnonymizerPreset;
  onUse: () => void;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);

  const onHover = () => {
    setLoading(true);
    setPreviewError(false);
    previewAnonymizerPresetRule(preset.rule)
      .then((r) => setPreview(r.value))
      .catch(() => { setPreview(null); setPreviewError(true); })
      .finally(() => setLoading(false));
  };

  return (
    <div className="preset-row" data-testid={`preset-custom-${preset.id}`} onMouseEnter={onHover}>
      <div className="preset-row__icon"><i className={`pi ${preset.icon ?? 'pi-bookmark'}`} /></div>
      <div className="preset-row__body">
        <div className="preset-row__name">{preset.name}</div>
        <div className="preset-row__desc">{preset.description ?? t('presets.noDescription')}</div>
      </div>
      <div className="preset-row__preview" data-testid={`preset-custom-preview-${preset.id}`}>
        {loading ? <i className="pi pi-spinner pi-spin" /> : preview ? <code>{preview}</code> : previewError ? <i className="pi pi-exclamation-triangle" role="img" title={t('presets.previewError')} aria-label={t('presets.previewError')} /> : '—'}
      </div>
      <div className="preset-row__actions">
        <button type="button" className="btn btn--ghost btn--sm" data-testid={`preset-edit-${preset.id}`} onClick={onEdit} title={t('presets.edit')} aria-label={t('presets.edit')}>
          <i className="pi pi-pencil" />
        </button>
        <button type="button" className="btn btn--ghost btn--sm" data-testid={`preset-delete-${preset.id}`} onClick={onDelete} title={t('presets.delete')} aria-label={t('presets.delete')} disabled={deleting}>
          <i className="pi pi-trash" style={{ color: 'var(--danger)' }} />
        </button>
        <button type="button" className="btn btn--primary btn--sm" data-testid={`preset-apply-${preset.id}`} onClick={onUse}>
          <i className="pi pi-check" />
          {t('presets.use')}
        </button>
      </div>
    </div>
  );
}

function EditorPanel({
  mode,
  draft,
  setDraft,
  submitting,
  onSubmit,
  onCancel,
}: {
  mode: 'create' | 'edit';
  draft: DraftPreset;
  setDraft: (d: DraftPreset) => void;
  submitting: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Focus the name field when the editor opens (replaces autoFocus).
  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);

  // Live preview of the current draft rule.
  useEffect(() => {
    void refreshPreview(draft.rule, setPreview, setLoading, setPreviewError);
  }, [draft.rule]);

  return (
    <section className="editor-panel" data-testid="preset-editor">
      <h4 className="card__title" style={{ marginBottom: 12, fontSize: 14 }}>
        {mode === 'create' ? t('presets.editor.newTitle') : t('presets.editor.editTitle', { name: draft.name })}
      </h4>

      <div className="stack" style={{ gap: 12 }}>
        <div className="field">
          <label className="field__label">{t('presets.editor.name')}</label>
          <input
            ref={nameInputRef}
            type="text"
            className="input"
            data-testid="preset-name-input"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            maxLength={100}
          />
        </div>

        <div className="field">
          <label className="field__label">{t('presets.editor.description')}</label>
          <input
            type="text"
            className="input"
            data-testid="preset-description-input"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            maxLength={500}
            placeholder={t('presets.editor.descriptionPlaceholder')}
          />
        </div>

        <div className="field">
          <label className="field__label">{t('presets.editor.icon')}</label>
          <input
            type="text"
            className="input"
            data-testid="preset-icon-input"
            value={draft.icon}
            onChange={(e) => setDraft({ ...draft, icon: e.target.value })}
            maxLength={50}
            placeholder="pi-bookmark"
          />
        </div>

        <div className="field">
          <label className="field__label">{t('presets.editor.rule')}</label>
          <RulePicker value={draft.rule} onChange={(rule) => { setDraft({ ...draft, rule }); refreshPreview(rule, setPreview, setLoading, setPreviewError); }} />
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }} data-testid="preset-editor-preview">
            {loading ? <i className="pi pi-spinner pi-spin" /> : preview ? <code>{t('presets.editor.livePreview', { value: preview })}</code> : previewError ? <i className="pi pi-exclamation-triangle" role="img" title={t('presets.previewError')} aria-label={t('presets.previewError')} /> : '—'}
          </div>
        </div>
      </div>

      <div className="row row--between" style={{ marginTop: 16 }}>
        <button type="button" className="btn btn--outline btn--sm" onClick={onCancel}>
          {t('presets.editor.cancel')}
        </button>
        <button type="button" className="btn btn--primary btn--sm" data-testid="preset-save-btn" onClick={onSubmit} disabled={submitting}>
          <i className="pi pi-check" />
          {mode === 'create' ? t('presets.editor.create') : t('presets.editor.save')}
        </button>
      </div>
    </section>
  );
}

function RulePicker({ value, onChange }: { value: string; onChange: (v: string) => void }): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  // Group system presets by category for the picker.
  const groups = new Map<string, AnonymizerSystemPreset[]>();
  for (const p of ANONYMIZER_SYSTEM_PRESETS) {
    const arr = groups.get(p.category) ?? [];
    arr.push(p);
    groups.set(p.category, arr);
  }
  return (
    <div className="rule-picker" data-testid="rule-picker">
      {Array.from(groups.entries()).map(([category, presets]) => (
        <div className="rule-picker__group" key={category}>
          <div className="rule-picker__group-label">{t(`presets.ruleGroup.${category}`)}</div>
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`rule-picker__row${value === p.rule ? ' rule-picker__row--active' : ''}`}
              onClick={() => onChange(p.rule)}
              data-testid={`rule-picker-${p.id}`}
            >
              <i className={`pi ${p.icon}`} />
              <span className="rule-picker__row__name">{t(`presets.system.${systemPresetI18nId(p.id)}.name`)}</span>
              <code className="rule-picker__row__preview">{p.rule}</code>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

async function refreshPreview(rule: string, setPreview: (v: string | null) => void, setLoading: (v: boolean) => void, setError?: (v: boolean) => void): Promise<void> {
  setLoading(true);
  try {
    const res = await previewAnonymizerPresetRule(rule);
    setPreview(res.value);
    setError?.(false);
  } catch {
    setPreview(null);
    setError?.(true);
  } finally {
    setLoading(false);
  }
}
