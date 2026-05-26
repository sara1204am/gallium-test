'use client';

// Form Engine — Editor toolbar (spec §6.1).
//
// Left: form title + `v{version}` chip + contextual state pill (Unsaved when
// dirty / Saved when clean / Read-only preview when viewing a historical
// version). Right: the action buttons — Undo, Redo, Generate from prompt (AI,
// Phase 8), Suggest fields (AI, Phase 8), Preview, History, Save version.
//
// Presentational: every action is a callback; AI buttons open their dialogs but
// the action itself is wired in Phase 8 (the dialogs render the disabled note).

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { SaveState } from './useFormSchema';

export interface EditorToolbarProps {
  title: string;
  version: number;
  saveState: SaveState;
  readOnly: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoBusy: boolean;
  redoBusy: boolean;
  saveBusy: boolean;
  previewOpen: boolean;
  /** Whether the Form Engine AI capability is enabled (gates the AI buttons). */
  aiEnabled: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onGenerate: () => void;
  onSuggest: () => void;
  onPreview: () => void;
  onHistory: () => void;
  onSave: () => void;
}

export function EditorToolbar({
  title,
  version,
  saveState,
  readOnly,
  canUndo,
  canRedo,
  undoBusy,
  redoBusy,
  saveBusy,
  previewOpen,
  aiEnabled,
  onUndo,
  onRedo,
  onGenerate,
  onSuggest,
  onPreview,
  onHistory,
  onSave,
}: EditorToolbarProps) {
  const t = useTranslations('formEngine.editor');
  const dirty = saveState === 'dirty' || saveState === 'saving' || saveState === 'error';

  return (
    <div className="fe-ed-toolbar">
      <div className="fe-ed-toolbar-title">
        <span className="fe-ed-toolbar-icon">
          <i className="pi pi-file" aria-hidden />
        </span>
        <div className="fe-ed-toolbar-titlebox">
          <div className="fe-ed-toolbar-titlerow">
            <span className="fe-ed-toolbar-name" title={title}>
              {title}
            </span>
            <span className="fe-ed-chip is-version">v{version}</span>
            {readOnly ? (
              <span className="fe-ed-chip is-readonly">
                <span className="fe-ed-chip-dot" aria-hidden />
                {t('readOnlyPreview')}
              </span>
            ) : dirty ? (
              <span className="fe-ed-chip is-unsaved">
                <span className="fe-ed-chip-dot" aria-hidden />
                {t('unsaved')}
              </span>
            ) : saveState === 'saved' ? (
              <span className="fe-ed-chip is-saved">
                <span className="fe-ed-chip-dot" aria-hidden />
                {t('saved')}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="fe-ed-toolbar-actions">
        <Button
          type="button"
          icon="pi pi-undo"
          text
          size="small"
          label={t('undo')}
          disabled={!canUndo || readOnly}
          loading={undoBusy}
          onClick={onUndo}
        />
        <Button
          type="button"
          icon="pi pi-refresh"
          text
          size="small"
          label={t('redo')}
          disabled={!canRedo || readOnly}
          loading={redoBusy}
          onClick={onRedo}
        />
        {aiEnabled && (
          <>
            <span className="fe-ed-toolbar-divider" aria-hidden />
            <Button
              type="button"
              icon="pi pi-sparkles"
              text
              size="small"
              label={t('ai.generateFromPrompt')}
              disabled={readOnly}
              onClick={onGenerate}
            />
            <Button
              type="button"
              icon="pi pi-lightbulb"
              text
              size="small"
              label={t('ai.suggestFields')}
              disabled={readOnly}
              onClick={onSuggest}
            />
          </>
        )}
        <span className="fe-ed-toolbar-divider" aria-hidden />
        <Button
          type="button"
          icon="pi pi-eye"
          text={!previewOpen}
          size="small"
          label={t('preview.open')}
          onClick={onPreview}
        />
        <Button
          type="button"
          icon="pi pi-history"
          text
          size="small"
          label={t('history')}
          onClick={onHistory}
        />
        <Button
          type="button"
          icon="pi pi-save"
          size="small"
          label={t('saveVersion')}
          disabled={readOnly || saveBusy}
          loading={saveBusy}
          onClick={onSave}
        />
      </div>
    </div>
  );
}
