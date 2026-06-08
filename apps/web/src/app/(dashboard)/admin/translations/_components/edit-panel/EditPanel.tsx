'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputSwitch } from 'primereact/inputswitch';
import { TabView, TabPanel } from 'primereact/tabview';
import { Message } from 'primereact/message';
import {
  AIConfigurationError,
  aiCheckGlossary,
  aiCheckLengths,
  aiGenerateOne,
  aiSuggest,
  aiValidate,
  checkUnique,
  createKey,
  getKey,
  updateKey,
  type AISuggestResponse,
  type AISuggestVariant,
  type AIValidateMessage,
  type ApiKey,
  type ApiKeyValue,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { useRecentlyEdited } from '../../_hooks/useRecentlyEdited';
import { useTranslationsSettingsStore } from '../../_hooks/useTranslationsSettingsStore';
import { useSpotlight } from '../onboarding/SpotlightContext';
import { Btn, AIBadge, StatusTag, Icon, KeyPathDisplay } from '../ui';
import type { StatusTagValue } from '../ui';
import { SuggestionsPanel } from './SuggestionsPanel';
import { SemanticValidateMessages } from './SemanticValidateMessages';
import { ExplainKeyOverlay, type ExplainKeyOverlayHandle } from './ExplainKeyOverlay';
import { DescriptionSuggestion } from './DescriptionSuggestion';
import { NamespaceSuggestion } from './NamespaceSuggestion';
import { PreviewIframeDialog } from './PreviewIframeDialog';

const KEY_PATH_REGEX = /^[a-zA-Z0-9._-]+$/;

export interface EditPanelProps {
  open: boolean;
  /** `'new'` for create mode, otherwise the key id. */
  keyId: string | null;
  /** Active languages (admin module supports at minimum the base lang). */
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  onClose: () => void;
  onSaved: () => void;
}

interface ValueDraft {
  value: string;
  status: 'DRAFT' | 'PUBLISHED';
  isAiGenerated: boolean;
  /** 0..1 — populated from server, refreshed when AI generates inline. */
  aiConfidence: number | null;
}

function toValueDraft(v: ApiKeyValue | undefined): ValueDraft {
  return {
    value: v?.value ?? '',
    status: v?.status ?? 'DRAFT',
    isAiGenerated: v?.isAiGenerated ?? false,
    aiConfidence: v?.aiConfidence ?? null,
  };
}

interface LangAiState {
  generating: boolean;
  suggesting: boolean;
  validating: boolean;
  suggestions: AISuggestResponse | null;
  selectedTone: 'formal' | 'neutral' | 'colloquial' | null;
}

const emptyAiState: LangAiState = {
  generating: false,
  suggesting: false,
  validating: false,
  suggestions: null,
  selectedTone: null,
};

/** Map FR-AI-04 inferredUiType → max OK ratio (≤ ratio is green). */
const UI_TYPE_MAX_RATIO: Record<string, number> = {
  button: 1.3,
  tab: 1.3,
  label: 1.4,
  heading: 1.5,
  body: 1.7,
};

export function EditPanel({ open, keyId, languages, onClose, onSaved }: EditPanelProps) {
  const toastRef = useTranslationsToast();
  const push = useRecentlyEdited((s) => s.push);
  const isNew = keyId === 'new';
  const t = useTranslations('translationManager.editPanel');
  const tToasts = useTranslations('translationManager.toasts');
  const tErrors = useTranslations('translationManager.errors');
  const tAria = useTranslations('translationManager.shell.aria');

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [keyData, setKeyData] = useState<ApiKey | null>(null);
  const [keyPath, setKeyPath] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [isShared, setIsShared] = useState(false);
  const [values, setValues] = useState<Record<string, ValueDraft>>({});
  const [keyPathTaken, setKeyPathTaken] = useState(false);
  const [codeTaken, setCodeTaken] = useState(false);
  const [keyPathError, setKeyPathError] = useState<string | null>(null);
  const [activeLang, setActiveLang] = useState(languages[0]?.code ?? 'en');
  const [activeTab, setActiveTab] = useState<'translation' | 'history'>('translation');

  // ─── AI-specific state ──────────────────────────────────────────────────
  const [aiByLang, setAiByLang] = useState<Record<string, LangAiState>>({});
  const [validateMessages, setValidateMessages] = useState<AIValidateMessage[] | null>(null);
  const [validateRunning, setValidateRunning] = useState(false);
  const [inferredUiType, setInferredUiType] = useState<string | null>(null);
  const [enBlurred, setEnBlurred] = useState(false);
  const explainRef = useRef<ExplainKeyOverlayHandle>(null);

  // Phase 4 — preview iframe + glossary deviation warnings + spotlight.
  const [previewLang, setPreviewLang] = useState<string | null>(null);
  const [glossaryByLang, setGlossaryByLang] = useState<
    Record<string, Array<{ term: string; expected: string; found: string }>>
  >({});
  const draftChipRef = useRef<HTMLSpanElement | null>(null);
  const aiGenerateBtnRef = useRef<HTMLButtonElement | null>(null);
  const { requestSpotlight } = useSpotlight();
  const settings = useTranslationsSettingsStore((s) => s.settings);
  const loadSettings = useTranslationsSettingsStore((s) => s.load);

  useEffect(() => {
    if (!open) return;
    void loadSettings();
  }, [open, loadSettings]);

  // Spotlight #2 — draft chip — once the panel is open and the chip mounts.
  useEffect(() => {
    if (!open || !keyData) return;
    requestSpotlight(2, draftChipRef);
  }, [open, keyData, requestSpotlight]);

  // Spotlight #4 — AI Generate button — first time it mounts in the panel.
  useEffect(() => {
    if (!open || !keyData) return;
    requestSpotlight(4, aiGenerateBtnRef);
  }, [open, keyData, requestSpotlight]);

  // Debounced glossary check on textarea blur for the current active lang.
  // We re-run it lazily on each handleSave too (see runGlossaryCheck below).
  const runGlossaryCheck = useCallback(async () => {
    if (isNew) return;
    try {
      const res = await aiCheckGlossary();
      // Filter to the active key only.
      const byLang: Record<string, Array<{ term: string; expected: string; found: string }>> = {};
      for (const d of res.deviations) {
        // The sync endpoint scans the whole corpus, but we only need entries
        // matching this key's path. Defer to keyData?.keyPath comparison.
        if (!keyData || d.keyPath !== keyData.keyPath) continue;
        const list = byLang[d.lang] ?? [];
        list.push({ term: d.term, expected: d.expected, found: d.found });
        byLang[d.lang] = list;
      }
      setGlossaryByLang(byLang);
    } catch {
      // Swallow — AI may be unconfigured, glossary empty, etc.
    }
  }, [isNew, keyData]);

  const setLangAi = (lang: string, patch: Partial<LangAiState>) =>
    setAiByLang((s) => ({ ...s, [lang]: { ...(s[lang] ?? emptyAiState), ...patch } }));

  const baseLang = useMemo(() => languages.find((l) => l.isBase) ?? languages[0], [languages]);

  // Load key data on open.
  useEffect(() => {
    if (!open || !keyId) return;
    const seed = () => {
      const empty: Record<string, ValueDraft> = {};
      for (const l of languages) {
        empty[l.code] = { value: '', status: 'DRAFT', isAiGenerated: false, aiConfidence: null };
      }
      setKeyData(null);
      setKeyPath('');
      setCode('');
      setDescription('');
      setIsShared(false);
      setValues(empty);
      setKeyPathTaken(false);
      setCodeTaken(false);
      setKeyPathError(null);
      setActiveTab('translation');
      setAiByLang({});
      setValidateMessages(null);
      setInferredUiType(null);
      setEnBlurred(false);
    };
    if (isNew) {
      seed();
      return;
    }
    setLoading(true);
    setAiByLang({});
    setValidateMessages(null);
    setInferredUiType(null);
    setEnBlurred(true); // existing key — EN value already entered, skip create-mode triggers.
    void getKey(keyId)
      .then((k) => {
        setKeyData(k);
        setKeyPath(k.keyPath);
        setCode(k.code);
        setDescription(k.description ?? '');
        setIsShared(k.isShared);
        const next: Record<string, ValueDraft> = {};
        for (const l of languages) next[l.code] = toValueDraft(k.values[l.code]);
        setValues(next);
        push({ id: k.id, keyPath: k.keyPath, status: k.status });
      })
      .catch((e) => {
        toastRef.current?.show({
          severity: 'error',
          summary: 'Error',
          detail: e instanceof Error ? e.message : 'Failed to load key',
          life: 4000,
        });
      })
      .finally(() => setLoading(false));
  }, [open, keyId, isNew, languages, push, toastRef]);

  // Debounced uniqueness check.
  useEffect(() => {
    if (!open || !keyPath) {
      setKeyPathTaken(false);
      setCodeTaken(false);
      return;
    }
    if (!KEY_PATH_REGEX.test(keyPath)) {
      setKeyPathError('Only letters, digits, underscores, dots, hyphens.');
      return;
    }
    setKeyPathError(null);
    const t = setTimeout(() => {
      void checkUnique({
        keyPath,
        code: code || undefined,
        excludeId: !isNew && keyData ? keyData.id : undefined,
      })
        .then((res) => {
          setKeyPathTaken(res.keyPathTaken);
          setCodeTaken(res.codeTaken);
        })
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(t);
  }, [keyPath, code, isNew, keyData, open]);

  const handleSave = useCallback(async () => {
    if (!baseLang) return;
    if (!keyPath || keyPathError || keyPathTaken || codeTaken) {
      toastRef.current?.show({
        severity: 'warn',
        summary: 'Cannot save',
        detail: 'Fix the validation errors first.',
        life: 3500,
      });
      return;
    }
    const baseValue = values[baseLang.code]?.value?.trim();
    if (!baseValue) {
      toastRef.current?.show({
        severity: 'warn',
        summary: 'Cannot save',
        detail: `Base language (${baseLang.name}) value is required.`,
        life: 3500,
      });
      return;
    }
    setSaving(true);
    try {
      const valuesPayload: Record<string, { value: string }> = {};
      for (const [lang, v] of Object.entries(values)) {
        valuesPayload[lang] = { value: v.value };
      }
      const payload = {
        keyPath,
        code: code || undefined,
        description: description || null,
        isShared,
        values: valuesPayload,
      };
      let saved: ApiKey;
      if (isNew) {
        saved = await createKey(payload);
        toastRef.current?.show({ severity: 'success', summary: tToasts('saved'), detail: saved.keyPath, life: 3000 });
      } else if (keyData) {
        saved = await updateKey(keyData.id, payload);
        toastRef.current?.show({ severity: 'success', summary: tToasts('saved'), detail: saved.keyPath, life: 3000 });
      } else {
        return;
      }
      push({ id: saved.id, keyPath: saved.keyPath, status: saved.status });
      // Fire-and-forget glossary check after save so deviations show up on
      // the next render of the panel (also visible from the AI Reports tab).
      void runGlossaryCheck();
      onSaved();
      onClose();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: tErrors('saveFailed'),
        detail: e instanceof Error ? e.message : tErrors('unknown'),
        life: 4000,
      });
    } finally {
      setSaving(false);
    }
  }, [baseLang, keyPath, keyPathError, keyPathTaken, codeTaken, values, code, description, isShared, isNew, keyData, push, onSaved, onClose, toastRef, runGlossaryCheck, tToasts, tErrors]);

  const charRatio = (text: string): { ratio: string; ok: boolean } | null => {
    const en = values[baseLang?.code ?? 'en']?.value ?? '';
    if (!en || !text) return null;
    const ratio = (text.length / en.length).toFixed(1);
    const r = parseFloat(ratio);
    return { ratio, ok: r >= 0.5 && r <= 2.0 };
  };

  /**
   * Per FR-AI-04 — color the length indicator green/yellow/red based on the
   * inferred UI type of the key. Falls back to the conservative `body`
   * threshold when no inference has run yet.
   */
  const ratioSeverity = (text: string): 'ok' | 'warn' | 'over' | null => {
    const en = values[baseLang?.code ?? 'en']?.value ?? '';
    if (!en || !text) return null;
    const ratio = text.length / en.length;
    const maxOk = inferredUiType ? UI_TYPE_MAX_RATIO[inferredUiType] ?? 1.7 : 1.7;
    if (ratio <= maxOk) return 'ok';
    if (ratio <= maxOk * 1.25) return 'warn';
    return 'over';
  };

  /** Fire-and-forget length-inference batch when an existing key has no cached UI type. */
  useEffect(() => {
    if (!open || isNew || !keyData) return;
    if (inferredUiType) return;
    const controller = new AbortController();
    void aiCheckLengths(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const own = res.issues.find((i) => i.keyId === keyData.id);
        // The check sets translation_key.metadata.inferredUiType server-side
        // even when no issue exists — but the only thing we can observe from
        // the response is the issue row. Re-fetching the key would be heavy,
        // so we cache whatever the issue reported, or `body` as a safe default.
        setInferredUiType(own?.inferredUiType ?? 'body');
      })
      .catch(() => {
        // Length inference is opportunistic — ignore failures (AI not configured, etc.).
      });
    return () => {
      controller.abort();
    };
  }, [open, isNew, keyData, inferredUiType]);

  // ─── AI: Generate one ──────────────────────────────────────────────────
  const runGenerate = async (lang: string) => {
    if (!keyData || isNew) return;
    setLangAi(lang, { generating: true });
    try {
      const res = await aiGenerateOne({ keyId: keyData.id, targetLang: lang });
      setValues((v) => ({
        ...v,
        [lang]: {
          value: res.translation,
          status: 'DRAFT',
          isAiGenerated: true,
          aiConfidence: res.confidence,
        },
      }));
      toastRef.current?.show({
        severity: 'success',
        summary: 'AI generated',
        detail: `${Math.round(res.confidence * 100)}% confidence`,
        life: 3000,
      });
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: 'AI not configured',
          detail: 'Set AI_KEY to use AI features.',
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: 'AI generate failed',
          detail: e instanceof Error ? e.message : 'Unknown',
          life: 4000,
        });
      }
    } finally {
      setLangAi(lang, { generating: false });
    }
  };

  // ─── AI: Suggestions panel ─────────────────────────────────────────────
  const runSuggestions = async (lang: string) => {
    if (!keyData || isNew) return;
    setLangAi(lang, { suggesting: true });
    try {
      const res = await aiSuggest({ keyId: keyData.id, targetLang: lang });
      setLangAi(lang, { suggesting: false, suggestions: res, selectedTone: null });
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: 'AI not configured',
          detail: 'Set AI_KEY to use AI features.',
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: 'Suggest failed',
          detail: e instanceof Error ? e.message : 'Unknown',
          life: 4000,
        });
      }
      setLangAi(lang, { suggesting: false });
    }
  };

  const onPickSuggestion = (
    lang: string,
    tone: 'formal' | 'neutral' | 'colloquial',
    variant: AISuggestVariant,
  ) => {
    setValues((v) => {
      const cur = v[lang] ?? { value: '', status: 'DRAFT' as const, isAiGenerated: false, aiConfidence: null };
      return {
        ...v,
        [lang]: {
          ...cur,
          value: variant.translation,
          isAiGenerated: true,
          aiConfidence: variant.confidence,
        },
      };
    });
    setLangAi(lang, { selectedTone: tone });
  };

  // ─── AI: Validate (semantic) ───────────────────────────────────────────
  const runValidate = async () => {
    if (!keyData || isNew) return;
    setValidateRunning(true);
    try {
      const res = await aiValidate({ keyId: keyData.id });
      setValidateMessages(res.messages);
    } catch (e) {
      if (e instanceof AIConfigurationError) {
        toastRef.current?.show({
          severity: 'warn',
          summary: 'AI not configured',
          detail: 'Set AI_KEY to use AI features.',
          life: 4000,
        });
      } else {
        toastRef.current?.show({
          severity: 'error',
          summary: 'Validate failed',
          detail: e instanceof Error ? e.message : 'Unknown',
          life: 4000,
        });
      }
    } finally {
      setValidateRunning(false);
    }
  };

  const isPlaceholderMismatch = (text: string): boolean => {
    const en = values[baseLang?.code ?? 'en']?.value ?? '';
    if (!en || !text) return false;
    const placeholders = (s: string) => (s.match(/\{[^}]+\}/g) ?? []).sort();
    return JSON.stringify(placeholders(en)) !== JSON.stringify(placeholders(text));
  };

  // Keyboard shortcut: Cmd/Ctrl+S to save.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, handleSave]);

  return (
    <Dialog
      visible={open}
      onHide={onClose}
      showHeader={false}
      modal
      dismissableMask
      blockScroll
      style={{ width: '600px', maxWidth: '95vw' }}
      contentStyle={{ height: '88vh', display: 'flex', flexDirection: 'column', padding: '1.25rem' }}
      className="tm-root tm-edit-panel tm-modal-panel"
      aria-modal="true"
    >
      {loading && (
        <div
          role="status"
          aria-live="polite"
          style={{ padding: 24, color: 'var(--tm-text-3)', fontSize: 13 }}
        >
          {tAria('loading')}…
        </div>
      )}
      {!loading && (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          {/* Header */}
          <div style={{ paddingBottom: 12, borderBottom: '1px solid var(--tm-border-light)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: 'var(--tm-text)',
                    fontFamily: 'var(--tm-mono)',
                    lineHeight: 1.2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>{isNew ? t('newTitle') : keyData?.keyPath ?? '—'}</span>
                  {!isNew && keyData && (
                    <>
                      <button
                        type="button"
                        title={t('aiExplain')}
                        aria-label={t('aiExplain')}
                        onClick={(e) => explainRef.current?.toggle(e)}
                        style={{
                          width: 22,
                          height: 22,
                          padding: 0,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: '1px solid var(--tm-border)',
                          borderRadius: 99,
                          background: 'var(--tm-ai-light)',
                          color: 'var(--tm-ai)',
                          cursor: 'pointer',
                        }}
                      >
                        <Icon name="info" size={12} color="var(--tm-ai)" />
                      </button>
                      <ExplainKeyOverlay ref={explainRef} keyId={keyData.id} />
                    </>
                  )}
                </div>
                {!isNew && keyData && (
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--tm-text-3)',
                      marginTop: 3,
                      fontFamily: 'var(--tm-mono)',
                    }}
                  >
                    {keyData.code}
                  </div>
                )}
                <div style={{ marginTop: 6, display: 'flex', gap: 6, alignItems: 'center' }}>
                  {keyData && <StatusTag status={keyData.status as StatusTagValue} small />}
                  <span
                    ref={draftChipRef}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '2px 8px',
                      borderRadius: 99,
                      background: '#fffbeb',
                      border: '1px solid #fde68a',
                      fontSize: 11,
                      color: '#92400e',
                    }}
                  >
                    <Icon name="pencil" size={10} color="#92400e" />
                    {t('unsavedChanges')}
                  </span>
                </div>
              </div>
            </div>
            <TabView
              activeIndex={activeTab === 'translation' ? 0 : 1}
              onTabChange={(e) => setActiveTab(e.index === 0 ? 'translation' : 'history')}
              style={{ marginTop: 12 }}
            >
              <TabPanel header={t('editTitle')} />
              <TabPanel header={t('history')} />
            </TabView>
          </div>

          {/* Body */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '14px 0' }}>
            {activeTab === 'translation' && (
              <>
                {/* Metadata */}
                <section
                  style={{
                    border: '1px solid var(--tm-border)',
                    borderRadius: 8,
                    padding: 14,
                    marginBottom: 16,
                    background: '#fafbfd',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 12 }}>
                    Key details
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div>
                      <label htmlFor="tm-edit-keypath" style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}>
                        {t('keyPathLabel')}
                      </label>
                      <InputText
                        id="tm-edit-keypath"
                        value={keyPath}
                        onChange={(e) => setKeyPath(e.target.value)}
                        invalid={Boolean(keyPathError || keyPathTaken)}
                        style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
                      />
                      {keyPathError && (
                        <div style={{ color: 'var(--tm-danger)', fontSize: 11, marginTop: 4 }}>
                          {keyPathError}
                        </div>
                      )}
                      {keyPathTaken && (
                        <div style={{ color: 'var(--tm-danger)', fontSize: 11, marginTop: 4 }}>
                          {t('keyPathTaken')}
                        </div>
                      )}
                      {isNew && baseLang && (
                        <NamespaceSuggestion
                          enabled={isNew}
                          keyPath={keyPath}
                          value={values[baseLang.code]?.value ?? ''}
                          onApply={(ns) => {
                            // Replace just the namespace portion (everything before the
                            // last `.`), keep the leaf intact. If no `.` exists yet, prefix.
                            const leaf = keyPath.includes('.') ? keyPath.split('.').pop() ?? keyPath : keyPath;
                            setKeyPath(`${ns}.${leaf}`);
                          }}
                        />
                      )}
                    </div>
                    <div>
                      <label htmlFor="tm-edit-code" style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}>
                        {t('codeLabel')}
                      </label>
                      <InputText
                        id="tm-edit-code"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        invalid={codeTaken}
                        style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
                        placeholder={t('codePlaceholder')}
                      />
                      {codeTaken && (
                        <div style={{ color: 'var(--tm-danger)', fontSize: 11, marginTop: 4 }}>
                          {t('codeTaken')}
                        </div>
                      )}
                    </div>
                    <div>
                      <label htmlFor="tm-edit-description" style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}>
                        {t('descriptionLabel')}
                      </label>
                      <InputTextarea
                        id="tm-edit-description"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={2}
                        style={{ width: '100%' }}
                      />
                      {isNew && enBlurred && !description && baseLang && values[baseLang.code]?.value && (
                        <DescriptionSuggestion
                          keyPath={keyPath}
                          value={values[baseLang.code]?.value ?? ''}
                          onApply={(d) => setDescription(d)}
                        />
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--tm-text-2)' }}>{t('sharedBadge')}</span>
                      <InputSwitch checked={isShared} onChange={(e) => setIsShared(Boolean(e.value))} />
                    </div>
                  </div>
                </section>

                {/* Context: breadcrumb */}
                {!isNew && keyData && (
                  <section
                    style={{
                      border: '1px solid var(--tm-border)',
                      borderRadius: 8,
                      padding: 12,
                      marginBottom: 16,
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
                      Context
                    </div>
                    <KeyPathDisplay keyPath={keyData.keyPath} />
                  </section>
                )}

                {/* Language tabs */}
                <section>
                  <div
                    style={{
                      display: 'flex',
                      gap: 0,
                      borderBottom: '1px solid var(--tm-border)',
                      overflowX: 'auto',
                    }}
                    role="tablist"
                  >
                    {languages.map((lang) => {
                      const val = values[lang.code] ?? { value: '', status: 'DRAFT', isAiGenerated: false };
                      const isActive = activeLang === lang.code;
                      const empty = !val.value;
                      return (
                        <button
                          type="button"
                          key={lang.code}
                          onClick={() => setActiveLang(lang.code)}
                          aria-selected={isActive}
                          role="tab"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '9px 13px',
                            border: 'none',
                            background: 'none',
                            cursor: 'pointer',
                            borderBottom: isActive ? '2px solid var(--tm-accent)' : '2px solid transparent',
                            color: isActive ? 'var(--tm-accent)' : 'var(--tm-text-3)',
                            fontSize: 12,
                            fontWeight: isActive ? 600 : 400,
                            fontFamily: 'var(--tm-font)',
                            marginBottom: -1,
                          }}
                        >
                          {lang.flag && <span>{lang.flag}</span>}
                          <span>{lang.name}</span>
                          {lang.isBase && (
                            <span
                              style={{
                                fontSize: 9,
                                fontWeight: 700,
                                color: 'var(--tm-accent)',
                                background: 'var(--tm-accent-light)',
                                padding: '0 3px',
                                borderRadius: 3,
                              }}
                            >
                              BASE
                            </span>
                          )}
                          {val.isAiGenerated && !empty && <Icon name="sparkles" size={10} color="var(--tm-ai)" />}
                          {empty && !lang.isBase && <Icon name="alertTriangle" size={10} color="#f59e0b" />}
                        </button>
                      );
                    })}
                    {/* Preview-iframe trigger (FR-UX-04) — disabled if no URL configured. */}
                    {activeLang && (
                      <button
                        type="button"
                        onClick={() => {
                          if (settings?.appPreviewUrl) setPreviewLang(activeLang);
                        }}
                        disabled={!settings?.appPreviewUrl}
                        title={
                          settings?.appPreviewUrl
                            ? `Preview app in ${activeLang}`
                            : 'Configure a preview URL in Settings to enable this feature.'
                        }
                        style={{
                          marginLeft: 'auto',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          background: 'none',
                          border: 'none',
                          padding: '6px 8px',
                          cursor: settings?.appPreviewUrl ? 'pointer' : 'not-allowed',
                          opacity: settings?.appPreviewUrl ? 1 : 0.5,
                          color: 'var(--tm-text-3)',
                          fontFamily: 'var(--tm-font)',
                          fontSize: 11,
                        }}
                        aria-label={t('previewButtonAria')}
                      >
                        <Icon name="eye" size={13} color="currentColor" />
                        {t('previewButton')}
                      </button>
                    )}
                  </div>

                  {languages.map((lang) => {
                    if (activeLang !== lang.code) return null;
                    const val = values[lang.code] ?? { value: '', status: 'DRAFT' as const, isAiGenerated: false, aiConfidence: null };
                    const ratio = charRatio(val.value);
                    const severity = ratioSeverity(val.value);
                    const mismatch = !lang.isBase && isPlaceholderMismatch(val.value);
                    const enValue = values[baseLang?.code ?? 'en']?.value ?? '';
                    const aiState = aiByLang[lang.code] ?? emptyAiState;
                    const ratioColor =
                      severity === 'over'
                        ? '#b91c1c'
                        : severity === 'warn'
                          ? '#b45309'
                          : '#16a34a';
                    return (
                      <div key={lang.code} style={{ padding: '14px 0 0' }}>
                        <div style={{ position: 'relative' }}>
                          <InputTextarea
                            value={val.value}
                            onChange={(e) =>
                              setValues((v) => ({ ...v, [lang.code]: { ...val, value: e.target.value } }))
                            }
                            onBlur={() => {
                              if (lang.isBase) setEnBlurred(true);
                            }}
                            rows={4}
                            style={{ width: '100%' }}
                            aria-label={t('valueAria', { lang: lang.name })}
                            placeholder={t('valuePlaceholder', { lang: lang.name })}
                            disabled={aiState.generating}
                          />
                          {aiState.generating && <div className="tm-skeleton-shimmer" aria-hidden />}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                          <StatusTag status={val.status} small />
                          {val.isAiGenerated && (
                            <AIBadge confidence={val.aiConfidence ?? undefined} />
                          )}
                          {mismatch && (
                            <span
                              style={{
                                fontSize: 11,
                                color: '#b45309',
                                background: '#fffbeb',
                                padding: '1px 6px',
                                borderRadius: 3,
                                border: '1px solid #fde68a',
                              }}
                            >
                              Placeholder mismatch vs EN
                            </span>
                          )}
                          {ratio && (
                            <span style={{ fontSize: 11, color: ratioColor, marginLeft: 'auto' }}>
                              {val.value.length} chars · {ratio.ratio}× EN
                              {inferredUiType && (
                                <span style={{ color: 'var(--tm-text-3)', marginLeft: 4 }}>
                                  · {inferredUiType}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                        {!lang.isBase && (
                          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                            <Btn
                              ref={aiGenerateBtnRef}
                              variant="outline"
                              icon="sparkles"
                              onClick={() => void runGenerate(lang.code)}
                              loading={aiState.generating}
                              disabled={isNew || !keyData}
                              title={isNew ? 'Save the key first to generate with AI' : undefined}
                            >
                              Generate with AI
                            </Btn>
                            <Btn
                              variant="outline"
                              icon="layers"
                              onClick={() => void runSuggestions(lang.code)}
                              loading={aiState.suggesting}
                              disabled={isNew || !keyData}
                              title={isNew ? 'Save the key first to fetch suggestions' : undefined}
                            >
                              Suggestions
                            </Btn>
                          </div>
                        )}
                        {!lang.isBase && (glossaryByLang[lang.code]?.length ?? 0) > 0 && (
                          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {(glossaryByLang[lang.code] ?? []).map((dev) => (
                              <Message
                                key={`${dev.term}-${dev.found}`}
                                severity="warn"
                                content={
                                  <div style={{ fontSize: 12, lineHeight: 1.4 }}>
                                    This translation uses <strong>"{dev.found}"</strong> but the
                                    glossary defines <strong>"{dev.expected}"</strong> for{' '}
                                    <strong>"{dev.term}"</strong>.
                                    <span style={{ display: 'inline-flex', gap: 6, marginLeft: 10 }}>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setValues((vs) => {
                                            const cur = vs[lang.code];
                                            if (!cur) return vs;
                                            const next = cur.value.replace(
                                              new RegExp(escapeRegex(dev.found), 'gi'),
                                              dev.expected,
                                            );
                                            return { ...vs, [lang.code]: { ...cur, value: next } };
                                          });
                                          setGlossaryByLang((g) => ({
                                            ...g,
                                            [lang.code]: (g[lang.code] ?? []).filter(
                                              (x) => x.term !== dev.term,
                                            ),
                                          }));
                                        }}
                                        style={{
                                          fontSize: 11,
                                          padding: '2px 7px',
                                          border: '1px solid #f59e0b',
                                          background: '#fff',
                                          color: '#92400e',
                                          borderRadius: 4,
                                          cursor: 'pointer',
                                          fontFamily: 'var(--tm-font)',
                                        }}
                                      >
                                        Apply
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setGlossaryByLang((g) => ({
                                            ...g,
                                            [lang.code]: (g[lang.code] ?? []).filter(
                                              (x) => x.term !== dev.term,
                                            ),
                                          }))
                                        }
                                        style={{
                                          fontSize: 11,
                                          padding: '2px 7px',
                                          border: '1px solid var(--tm-border)',
                                          background: '#fff',
                                          color: 'var(--tm-text-2)',
                                          borderRadius: 4,
                                          cursor: 'pointer',
                                          fontFamily: 'var(--tm-font)',
                                        }}
                                      >
                                        Keep mine
                                      </button>
                                    </span>
                                  </div>
                                }
                              />
                            ))}
                          </div>
                        )}
                        {!lang.isBase && aiState.suggestions && (
                          <SuggestionsPanel
                            data={aiState.suggestions}
                            selected={aiState.selectedTone}
                            langCode={lang.code}
                            onSelect={(tone, variant) => onPickSuggestion(lang.code, tone, variant)}
                          />
                        )}
                        {!lang.isBase && enValue && (
                          <div
                            style={{
                              marginTop: 12,
                              padding: '8px 10px',
                              background: '#f8faff',
                              borderRadius: 6,
                              border: '1px solid #dbeafe',
                            }}
                          >
                            <div style={{ fontSize: 10, fontWeight: 600, color: '#93c5fd', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>
                              {baseLang?.flag ?? ''} {baseLang?.name} (reference)
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--tm-text-2)' }}>{enValue}</div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>

                {/* AI semantic-validate panel — sits below the language tabs. */}
                {!isNew && keyData && (
                  <section style={{ marginTop: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Btn
                        variant="outline"
                        icon="sparkles"
                        onClick={() => void runValidate()}
                        loading={validateRunning}
                      >
                        Validate with AI
                      </Btn>
                      <span style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>
                        Cross-language semantic checks
                      </span>
                    </div>
                    {validateMessages && (
                      <SemanticValidateMessages
                        messages={validateMessages}
                        onApplySuggestion={(lang, value) =>
                          setValues((v) => {
                            const cur = v[lang] ?? {
                              value: '',
                              status: 'DRAFT' as const,
                              isAiGenerated: false,
                              aiConfidence: null,
                            };
                            return { ...v, [lang]: { ...cur, value } };
                          })
                        }
                      />
                    )}
                  </section>
                )}
              </>
            )}

            {activeTab === 'history' && (
              <div style={{ padding: '0 4px' }}>
                <KeyHistoryList keyId={!isNew && keyData ? keyData.id : null} />
              </div>
            )}
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '12px 0',
              borderTop: '1px solid var(--tm-border)',
              display: 'flex',
              gap: 8,
              background: '#fafbfd',
              marginTop: 8,
            }}
          >
            <Btn
              variant="primary"
              onClick={() => void handleSave()}
              loading={saving}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              Save as draft
            </Btn>
            <Btn variant="outline" onClick={onClose}>
              Discard
            </Btn>
          </div>
        </div>
      )}
      {settings?.appPreviewUrl && previewLang && (
        <PreviewIframeDialog
          open={previewLang !== null}
          onClose={() => setPreviewLang(null)}
          appPreviewUrl={settings.appPreviewUrl}
          previewQueryParam={settings.previewQueryParam}
          lang={
            languages.find((l) => l.code === previewLang) ?? {
              code: previewLang,
              name: previewLang,
              flag: null,
            }
          }
        />
      )}
    </Dialog>
  );
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ─── Inline history list (Phase 2 minimal) ───────────────────────────────────

interface HistoryEntry {
  id: string;
  date: string;
  changeType: string;
  previousValue: string | null;
  newValue: string | null;
  languageCode: string | null;
  changedBy: string;
}

function KeyHistoryList({ keyId }: { keyId: string | null }) {
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const toastRef = useTranslationsToast();

  useEffect(() => {
    if (!keyId) {
      setItems([]);
      return;
    }
    setLoading(true);
    void fetch(`/api/translations/history?keyId=${keyId}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((res: { rows: HistoryEntry[] }) => setItems(res.rows ?? []))
      .finally(() => setLoading(false));
  }, [keyId]);

  const onRevert = async (id: string) => {
    try {
      const csrf = document.cookie.split(';').find((c) => c.trim().startsWith('ga10_csrf='))?.split('=')[1];
      const res = await fetch(`/api/translations/history/${id}/revert`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'x-csrf-token': csrf ?? '' },
      });
      if (!res.ok) throw new Error('Revert failed');
      toastRef.current?.show({ severity: 'success', summary: 'Reverted', detail: 'Value restored as DRAFT.', life: 3000 });
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Revert failed',
        detail: e instanceof Error ? e.message : 'Unknown error',
        life: 4000,
      });
    }
  };

  if (loading) return <div style={{ color: 'var(--tm-text-3)', fontSize: 13 }}>Loading…</div>;
  if (items.length === 0) return <div style={{ color: 'var(--tm-text-3)', fontSize: 13 }}>No history yet.</div>;

  return (
    <div>
      {items.map((h) => (
        <div
          key={h.id}
          style={{
            display: 'flex',
            gap: 12,
            paddingBottom: 14,
            marginBottom: 14,
            borderBottom: '1px solid var(--tm-border-light)',
          }}
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: h.changeType === 'AI_GENERATED' ? 'var(--tm-ai-light)' : 'var(--tm-accent-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {h.changeType === 'AI_GENERATED' ? (
              <Icon name="sparkles" size={13} color="var(--tm-ai)" />
            ) : (
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tm-accent)' }}>U</span>
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--tm-text-2)' }}>{h.changedBy}</span>
              <span style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>{new Date(h.date).toLocaleString()}</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: 'var(--tm-text-3)',
                  background: 'var(--tm-border)',
                  padding: '1px 5px',
                  borderRadius: 3,
                }}
              >
                {h.changeType}
              </span>
            </div>
            {h.languageCode && (
              <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginBottom: 3 }}>{h.languageCode}</div>
            )}
            {h.previousValue && (
              <div style={{ fontSize: 12, color: '#dc2626', textDecoration: 'line-through', marginBottom: 2 }}>
                {h.previousValue}
              </div>
            )}
            {h.newValue && (
              <div style={{ fontSize: 12, color: '#16a34a', fontWeight: 500 }}>{h.newValue}</div>
            )}
            {h.changeType !== 'AI_GENERATED' && h.changeType !== 'DELETE' && (
              <button
                type="button"
                onClick={() => void onRevert(h.id)}
                style={{
                  marginTop: 6,
                  fontSize: 11,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  color: 'var(--tm-accent)',
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  fontFamily: 'var(--tm-font)',
                }}
              >
                <Icon name="undo" size={11} color="currentColor" /> Revert to this
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
