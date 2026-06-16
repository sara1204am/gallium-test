'use client';

// Form Engine — Editor toolbar (Claude prototype parity).
//
// Left: form title + `v{version}` chip + contextual state pill (Unsaved when
// dirty / Saved when clean / Read-only preview when viewing a historical
// version). Right: action buttons in order — Undo, Redo, Generate from prompt
// (AI), Suggest fields (AI), Theme, Preview, History, Save version.
//
// AI buttons are ALWAYS visible. When the workspace AI capability is off the
// onClick handlers surface a toast (handled in the parent). The Theme button
// opens an `OverlayPanel` popover that sets two CSS variables on the editor's
// `.fe-scope` outer container and persists the choices to `localStorage`.

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { OverlayPanel } from 'primereact/overlaypanel';
import type { SaveState } from './useFormSchema';

export interface ThemeAccent {
  id: string;
  /** i18n key under `formEngine.editor.theme`. */
  labelKey: string;
  /** CSS color used both for the swatch and as `--fe-accent`. */
  color: string;
}

/** The five prototype accents — applied as `--fe-accent` on `.fe-scope`. */
export const THEME_ACCENTS: ThemeAccent[] = [
  { id: 'indigo', labelKey: 'indigo', color: '#4f46e5' },
  { id: 'teal', labelKey: 'teal', color: '#0f766e' },
  { id: 'amber', labelKey: 'amber', color: '#b45309' },
  { id: 'rose', labelKey: 'rose', color: '#be185d' },
  { id: 'neutral', labelKey: 'neutral', color: '#1f2937' },
];

export type ThemeBackground = 'warm' | 'cool' | 'paper';

export const THEME_BACKGROUNDS: Array<{
  id: ThemeBackground;
  labelKey: string;
  bg: string;
}> = [
  { id: 'warm', labelKey: 'bgWarm', bg: '#f7f6f3' },
  { id: 'cool', labelKey: 'bgCool', bg: '#f3f4f6' },
  { id: 'paper', labelKey: 'bgPaper', bg: '#ffffff' },
];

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
  profilesOpen: boolean;
  /** Workspace AI capability — Generate / Suggest stay visible but click-gated. */
  aiEnabled: boolean;
  themeAccentId: string;
  themeBackground: ThemeBackground;
  onUndo: () => void;
  onRedo: () => void;
  onGenerate: () => void;
  onSuggest: () => void;
  onPreview: () => void;
  onHistory: () => void;
  onProfiles: () => void;
  onSave: () => void;
  onThemeAccent: (id: string) => void;
  onThemeBackground: (id: ThemeBackground) => void;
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
  profilesOpen,
  aiEnabled: _aiEnabled,
  themeAccentId,
  themeBackground,
  onUndo,
  onRedo,
  onGenerate,
  onSuggest,
  onPreview,
  onHistory,
  onProfiles,
  onSave,
  onThemeAccent,
  onThemeBackground,
}: EditorToolbarProps) {
  const t = useTranslations('formEngine.editor');
  const tTheme = useTranslations('formEngine.editor.theme');
  const tProfiles = useTranslations('formEngine.profiles');
  const themeOpRef = useRef<OverlayPanel>(null);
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
          size="small"
          label={t('redo')}
          aria-label={t('redo')}
          tooltip={t('redo')}
          tooltipOptions={{ position: 'bottom' }}
          disabled={!canRedo || readOnly}
          loading={redoBusy}
          onClick={onRedo}
        />
        <span className="fe-ed-toolbar-divider" aria-hidden />
        <Button
          type="button"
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
        <Button
          type="button"
          icon="pi pi-palette"
          text
          size="small"
          label={tTheme('open')}
          aria-label={tTheme('open')}
          tooltip={tTheme('open')}
          tooltipOptions={{ position: 'bottom' }}
          onClick={(e) => themeOpRef.current?.toggle(e)}
        />
        <OverlayPanel ref={themeOpRef} className="fe-ed-theme-popover">
          <div className="fe-scope fe-ed-theme-popover-body">
            <h4 className="fe-ed-theme-title">{tTheme('title')}</h4>
            <p className="fe-ed-theme-subtitle">{tTheme('subtitle')}</p>

            <div className="fe-ed-theme-section">
              <span className="fe-ed-field-label">{tTheme('accent')}</span>
              <div className="fe-ed-theme-swatches">
                {THEME_ACCENTS.map((a) => (
                  <Button
                    key={a.id}
                    type="button"
                    text
                    rounded
                    tooltip={tTheme(a.labelKey)}
                    tooltipOptions={{ position: 'bottom' }}
                    aria-label={tTheme(a.labelKey)}
                    aria-pressed={themeAccentId === a.id}
                    onClick={() => onThemeAccent(a.id)}
                    className={`fe-ed-theme-accent-dot${
                      themeAccentId === a.id ? ' is-on' : ''
                    }`}
                    style={{ background: a.color }}
                  />
                ))}
              </div>
            </div>

            <div className="fe-ed-theme-section">
              <span className="fe-ed-field-label">{tTheme('background')}</span>
              {/* biome-ignore lint/a11y/useSemanticElements: styled segmented control whose <Button> children are grouped via role/aria; a <fieldset> would inject default chrome and min-width that break this inline-flex layout */}
              <div className="fe-ed-segmented" role="group">
                {THEME_BACKGROUNDS.map((b) => (
                  <Button
                    key={b.id}
                    type="button"
                    text
                    size="small"
                    aria-pressed={themeBackground === b.id}
                    className={`fe-ed-segment${
                      themeBackground === b.id ? ' is-on' : ''
                    }`}
                    onClick={() => onThemeBackground(b.id)}
                    label={tTheme(b.labelKey)}
                  />
                ))}
              </div>
            </div>
          </div>
        </OverlayPanel>
        <Button
          type="button"
          icon="pi pi-eye"
          text={!previewOpen}
          size="small"
          label={t('preview.open')}
          aria-label={t('preview.open')}
          tooltip={t('preview.open')}
          tooltipOptions={{ position: 'bottom' }}
          onClick={onPreview}
        />
        <Button
          type="button"
          icon="pi pi-history"
          text
          size="small"
          label={t('history')}
          aria-label={t('history')}
          tooltip={t('history')}
          tooltipOptions={{ position: 'bottom' }}
          onClick={onHistory}
        />
        <Button
          type="button"
          icon="pi pi-shield"
          text={!profilesOpen}
          size="small"
          label={tProfiles('tab')}
          aria-label={tProfiles('tab')}
          tooltip={tProfiles('tab')}
          tooltipOptions={{ position: 'bottom' }}
          onClick={onProfiles}
        />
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
