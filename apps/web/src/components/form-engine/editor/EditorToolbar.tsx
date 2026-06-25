'use client';

// Form Engine — Editor toolbar.
//
// Left: form title + `v{version}` chip + contextual state pill (Unsaved when
// dirty / Saved when clean / Read-only preview when viewing a historical
// version). Right: action buttons grouped by intent with dividers —
//   [Undo · Redo] | [Generate · Suggest (AI)] | [Preview] | [History · Profiles]
//   | [Save version].
//
// AI buttons are ALWAYS visible. When the workspace AI capability is off the
// onClick handlers surface a toast (handled in the parent). Secondary actions
// are icon-only with tooltips; "Save version" is the single filled primary.

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { SaveState } from './useFormSchema';

export interface EditorToolbarProps {
  /** Where the leading back button returns to (the workbench list). */
  backHref: string;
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
  profilesOpen: boolean;
  /** Workspace AI capability — Generate / Suggest stay visible but click-gated. */
  aiEnabled: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onGenerate: () => void;
  onSuggest: () => void;
  onPreview: () => void;
  onHistory: () => void;
  onProfiles: () => void;
  onSave: () => void;
}

export function EditorToolbar({
  backHref,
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
  profilesOpen,
  aiEnabled: _aiEnabled,
  onUndo,
  onRedo,
  onGenerate,
  onSuggest,
  onPreview,
  onHistory,
  onProfiles,
  onSave,
}: EditorToolbarProps) {
  const t = useTranslations('formEngine.editor');
  const tProfiles = useTranslations('formEngine.profiles');
  const dirty = saveState === 'dirty' || saveState === 'saving' || saveState === 'error';

  return (
    <div className="fe-ed-toolbar">
      <Link
        href={backHref}
        className="fe-ed-toolbar-back"
        aria-label={t('backToWorkbench')}
        title={t('backToWorkbench')}
      >
        <i className="pi pi-arrow-left" aria-hidden />
      </Link>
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
        {/* History of edits */}
        <Button
          type="button"
          icon="pi pi-undo"
          text
          rounded
          size="small"
          aria-label={t('undo')}
          tooltip={t('undo')}
          tooltipOptions={{ position: 'bottom' }}
          disabled={!canUndo || readOnly}
          loading={undoBusy}
          onClick={onUndo}
        />
        <Button
          type="button"
          icon="pi pi-refresh"
          text
          rounded
          size="small"
          aria-label={t('redo')}
          tooltip={t('redo')}
          tooltipOptions={{ position: 'bottom' }}
          disabled={!canRedo || readOnly}
          loading={redoBusy}
          onClick={onRedo}
        />
        <span className="fe-ed-toolbar-divider" aria-hidden />

        {/* AI authoring */}
        <Button
          type="button"
          className="fe-ed-toolbar-collapse"
          icon="pi pi-sparkles"
          text
          size="small"
          label={t('ai.generateFromPrompt')}
          aria-label={t('ai.generateFromPrompt')}
          tooltip={t('ai.generateFromPrompt')}
          tooltipOptions={{ position: 'bottom' }}
          disabled={readOnly}
          onClick={onGenerate}
        />
        <Button
          type="button"
          className="fe-ed-toolbar-collapse"
          icon="pi pi-lightbulb"
          text
          size="small"
          label={t('ai.suggestFields')}
          aria-label={t('ai.suggestFields')}
          tooltip={t('ai.suggestFields')}
          tooltipOptions={{ position: 'bottom' }}
          disabled={readOnly}
          onClick={onSuggest}
        />
        <span className="fe-ed-toolbar-divider" aria-hidden />

        {/* Preview */}
        <Button
          type="button"
          className="fe-ed-toolbar-collapse"
          icon="pi pi-eye"
          text={!previewOpen}
          size="small"
          label={t('preview.open')}
          aria-label={t('preview.open')}
          tooltip={t('preview.open')}
          tooltipOptions={{ position: 'bottom' }}
          onClick={onPreview}
        />
        <span className="fe-ed-toolbar-divider" aria-hidden />

        {/* Metadata overlays */}
        <Button
          type="button"
          icon="pi pi-history"
          text
          rounded
          size="small"
          aria-label={t('history')}
          tooltip={t('history')}
          tooltipOptions={{ position: 'bottom' }}
          onClick={onHistory}
        />
        <Button
          type="button"
          icon="pi pi-shield"
          text={!profilesOpen}
          rounded
          size="small"
          aria-label={tProfiles('tab')}
          tooltip={tProfiles('tab')}
          tooltipOptions={{ position: 'bottom' }}
          onClick={onProfiles}
        />
        <span className="fe-ed-toolbar-divider" aria-hidden />

        {/* Primary action */}
        <Button
          type="button"
          className="fe-ed-toolbar-save"
          icon="pi pi-save"
          size="small"
          label={t('saveVersion')}
          aria-label={t('saveVersion')}
          disabled={readOnly || saveBusy}
          loading={saveBusy}
          onClick={onSave}
        />
      </div>
    </div>
  );
}
