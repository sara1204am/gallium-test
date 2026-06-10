'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputSwitch } from 'primereact/inputswitch';
import { TabView, TabPanel } from 'primereact/tabview';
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

import { Btn, StatusTag, Icon, KeyPathDisplay } from '../ui';
import type { StatusTagValue } from '../ui';
import { SemanticValidateMessages } from './SemanticValidateMessages';
import { ExplainKeyOverlay, type ExplainKeyOverlayHandle } from './ExplainKeyOverlay';
import { DescriptionSuggestion } from './DescriptionSuggestion';
import { NamespaceSuggestion } from './NamespaceSuggestion';
import { PreviewIframeDialog } from './PreviewIframeDialog';
import { KeyHistoryList } from './KeyHistoryList';
import { FieldLabel, TextInput } from './EditPanelFields';
import { ValueEditor } from './ValueEditor';

// NOTE(integration): `KEY_PATH_REGEX` and `escapeRegex` are local copies. No
// shared `_helpers.ts` exists yet under the module. When one is introduced and
// exports these, import from there and delete the locals.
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
  const [translateAllBusy, setTranslateAllBusy] = useState(false);
  const explainRef = useRef<ExplainKeyOverlayHandle>(null);

  // Phase 4 — preview iframe + glossary deviation warnings.
  const [previewLang, setPreviewLang] = useState<string | null>(null);
  const [glossaryByLang, setGlossaryByLang] = useState<
    Record<string, Array<{ term: string; expected: string; found: string }>>
  >({});
  const [settings, setSettings] = useState<{
    appPreviewUrl: string | null;
    previewQueryParam: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetch('/api/translations/settings', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setSettings(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open]);

  // While translating, block every action in the panel (clicks + Escape close).
  useEffect(() => {
    if (!translateAllBusy) return;
    const block = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', block, true);
    return () => window.removeEventListener('keydown', block, true);
  }, [translateAllBusy]);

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
  const targetLangs = useMemo(() => languages.filter((l) => !l.isBase), [languages]);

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
        toastRef.current?.show({
          severity: 'success',
          summary: tToasts('saved'),
          detail: saved.keyPath,
          life: 3000,
        });
      } else if (keyData) {
        saved = await updateKey(keyData.id, payload);
        toastRef.current?.show({
          severity: 'success',
          summary: tToasts('saved'),
          detail: saved.keyPath,
          life: 3000,
        });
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
  }, [
    baseLang,
    keyPath,
    keyPathError,
    keyPathTaken,
    codeTaken,
    values,
    code,
    description,
    isShared,
    isNew,
    keyData,
    push,
    onSaved,
    onClose,
    toastRef,
    runGlossaryCheck,
    tToasts,
    tErrors,
  ]);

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
    const maxOk = inferredUiType ? (UI_TYPE_MAX_RATIO[inferredUiType] ?? 1.7) : 1.7;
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

  // ─── AI: Translate from English into every target language ──────────────
  // Mirrors the prototype "Translate all" affordance using the proven
  // per-language generate-one path (sequential), blocking the panel until done.
  const runTranslateAll = async () => {
    if (!keyData || isNew) return;
    const baseValue = values[baseLang?.code ?? 'en']?.value?.trim();
    if (!baseValue) {
      toastRef.current?.show({
        severity: 'warn',
        summary: 'Cannot translate',
        detail: `Add the base (${baseLang?.name ?? 'EN'}) value first.`,
        life: 3500,
      });
      return;
    }
    setTranslateAllBusy(true);
    let ok = 0;
    let configError = false;
    try {
      for (const lang of targetLangs) {
        try {
          const res = await aiGenerateOne({ keyId: keyData.id, targetLang: lang.code });
          setValues((v) => ({
            ...v,
            [lang.code]: {
              value: res.translation,
              status: 'DRAFT',
              isAiGenerated: true,
              aiConfidence: res.confidence,
            },
          }));
          ok += 1;
        } catch (e) {
          if (e instanceof AIConfigurationError) {
            configError = true;
            break;
          }
          // Skip a single-language failure; keep going for the rest.
        }
      }
    } finally {
      setTranslateAllBusy(false);
    }
    if (configError) {
      toastRef.current?.show({
        severity: 'warn',
        summary: 'AI not configured',
        detail: 'Set AI_KEY to use AI features.',
        life: 4000,
      });
    } else {
      toastRef.current?.show({
        severity: 'success',
        summary: 'Translated',
        detail: `${ok} language${ok === 1 ? '' : 's'} drafted — review low-confidence values.`,
        life: 3500,
      });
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
      const cur = v[lang] ?? {
        value: '',
        status: 'DRAFT' as const,
        isAiGenerated: false,
        aiConfidence: null,
      };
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

  const applyGlossary = (lang: string, dev: { term: string; expected: string; found: string }) => {
    setValues((vs) => {
      const cur = vs[lang];
      if (!cur) return vs;
      const next = cur.value.replace(new RegExp(escapeRegex(dev.found), 'gi'), dev.expected);
      return { ...vs, [lang]: { ...cur, value: next } };
    });
    dismissGlossary(lang, dev);
  };

  const dismissGlossary = (lang: string, dev: { term: string }) => {
    setGlossaryByLang((g) => ({
      ...g,
      [lang]: (g[lang] ?? []).filter((x) => x.term !== dev.term),
    }));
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

  const baseValueText = values[baseLang?.code ?? 'en']?.value ?? '';
  const eyebrowColor = 'var(--tm-accent)';

  return (
    <AppDialog
      visible={open}
      onHide={onClose}
      showHeader={false}
      modal
      dismissableMask
      blockScroll
      style={{ width: '620px', maxWidth: '95vw' }}
      maskStyle={{ background: 'rgba(20,26,40,.4)' }}
      contentStyle={{
        height: '88vh',
        display: 'flex',
        flexDirection: 'column',
        padding: 0,
        borderRadius: 16,
        overflow: 'hidden',
        background: 'var(--tm-surface)',
      }}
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
        <div
          style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}
        >
          {/* Translate-all blocking overlay */}
          {translateAllBusy && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 60,
                cursor: 'wait',
                background: 'color-mix(in srgb, var(--tm-surface) 60%, transparent)',
                backdropFilter: 'blur(1.5px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 11,
                  padding: '13px 20px',
                  background: 'var(--tm-surface)',
                  border: '1px solid var(--tm-border)',
                  borderRadius: 12,
                  boxShadow: 'var(--tm-sh-lg)',
                  color: 'var(--tm-ai)',
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                <Icon name="sparkles" size={18} color="var(--tm-ai)" />
                Translating to {targetLangs.length} languages…
              </div>
            </div>
          )}

          {/* ── Header ──────────────────────────────────────────────────── */}
          <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--tm-border)' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                      color: eyebrowColor,
                    }}
                  >
                    {isNew ? t('newTitle') : t('editTitle')}
                  </span>
                  {!isNew && keyData && (
                    <StatusTag status={keyData.status as StatusTagValue} small />
                  )}
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 500,
                    color: 'var(--tm-text)',
                    fontFamily: 'var(--tm-mono)',
                    lineHeight: 1.2,
                    wordBreak: 'break-all',
                  }}
                >
                  {isNew ? keyPath || 'untitled.key' : (keyData?.keyPath ?? '—')}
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
              </div>
              <div style={{ display: 'flex', gap: 2 }}>
                {!isNew && keyData && (
                  <>
                    <button
                      type="button"
                      title={t('aiExplain')}
                      aria-label={t('aiExplain')}
                      onClick={(e) => explainRef.current?.toggle(e)}
                      style={{
                        width: 30,
                        height: 30,
                        padding: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: 'none',
                        borderRadius: 8,
                        background: 'transparent',
                        color: 'var(--tm-ai)',
                        cursor: 'pointer',
                      }}
                    >
                      <Icon name="info" size={18} color="var(--tm-ai)" />
                    </button>
                    <ExplainKeyOverlay ref={explainRef} keyId={keyData.id} />
                  </>
                )}
                <button
                  type="button"
                  title={t('close')}
                  aria-label={t('close')}
                  onClick={onClose}
                  style={{
                    width: 30,
                    height: 30,
                    padding: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: 'none',
                    borderRadius: 8,
                    background: 'transparent',
                    color: 'var(--tm-text-3)',
                    cursor: 'pointer',
                  }}
                >
                  <Icon name="x" size={19} color="currentColor" />
                </button>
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

          {/* ── Body ────────────────────────────────────────────────────── */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '20px 22px',
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
            }}
          >
            {activeTab === 'translation' && (
              <>
                {/* Metadata */}
                <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <FieldLabel htmlFor="tm-edit-keypath">{t('keyPathLabel')}</FieldLabel>
                    <TextInput
                      id="tm-edit-keypath"
                      value={keyPath}
                      onChange={(v) => setKeyPath(v)}
                      mono
                      placeholder={t('keyPathPlaceholder')}
                      error={Boolean(keyPathError || keyPathTaken)}
                      success={isNew && Boolean(keyPath) && !keyPathError && !keyPathTaken}
                      aria-invalid={Boolean(keyPathError || keyPathTaken)}
                    />
                    {keyPathError && (
                      <div style={errTextStyle}>
                        <Icon name="alertTriangle" size={12} color="var(--tm-danger)" />
                        {keyPathError}
                      </div>
                    )}
                    {keyPathTaken && (
                      <div style={errTextStyle}>
                        <Icon name="alertTriangle" size={12} color="var(--tm-danger)" />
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
                          const leaf = keyPath.includes('.')
                            ? (keyPath.split('.').pop() ?? keyPath)
                            : keyPath;
                          setKeyPath(`${ns}.${leaf}`);
                        }}
                      />
                    )}
                  </div>
                  <div>
                    <FieldLabel htmlFor="tm-edit-code" hint="· auto-derived">
                      {t('codeLabel')}
                    </FieldLabel>
                    <TextInput
                      id="tm-edit-code"
                      value={code}
                      onChange={(v) => setCode(v)}
                      mono
                      placeholder={t('codePlaceholder')}
                      error={codeTaken}
                      aria-invalid={codeTaken}
                    />
                    {codeTaken && (
                      <div style={errTextStyle}>
                        <Icon name="alertTriangle" size={12} color="var(--tm-danger)" />
                        {t('codeTaken')}
                      </div>
                    )}
                  </div>
                  <div>
                    <FieldLabel htmlFor="tm-edit-description">{t('descriptionLabel')}</FieldLabel>
                    <InputTextarea
                      id="tm-edit-description"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={2}
                      style={{ width: '100%', borderRadius: 8 }}
                      placeholder={t('descriptionPlaceholder')}
                    />
                    {isNew &&
                      enBlurred &&
                      !description &&
                      baseLang &&
                      values[baseLang.code]?.value && (
                        <DescriptionSuggestion
                          keyPath={keyPath}
                          value={values[baseLang.code]?.value ?? ''}
                          onApply={(d) => setDescription(d)}
                        />
                      )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--tm-text-2)' }}>
                      {t('sharedBadge')}
                    </span>
                    <InputSwitch
                      checked={isShared}
                      onChange={(e) => setIsShared(Boolean(e.value))}
                    />
                  </div>
                </section>

                {/* Context breadcrumb */}
                {!isNew && keyData && (
                  <section>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--tm-text-3)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        marginBottom: 8,
                      }}
                    >
                      Context
                    </div>
                    <KeyPathDisplay keyPath={keyData.keyPath} />
                  </section>
                )}

                {/* Languages */}
                <section>
                  {/* Translate-from-English banner */}
                  {targetLangs.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '11px 13px',
                        marginBottom: 14,
                        borderRadius: 10,
                        background: 'var(--tm-ai-tint)',
                        border: '1px solid var(--tm-ai-light)',
                      }}
                    >
                      <div
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 8,
                          flexShrink: 0,
                          background: 'color-mix(in srgb, var(--tm-ai) 14%, transparent)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--tm-ai)',
                        }}
                      >
                        <Icon name="globe" size={16} color="var(--tm-ai)" />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--tm-text)' }}>
                          Translate from {baseLang?.name ?? 'English'}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--tm-text-3)', marginTop: 1 }}>
                          Fill {targetLangs.map((l) => l.name).join(' + ')} from the base value in
                          one click.
                        </div>
                      </div>
                      <Btn
                        variant="ai"
                        size="sm"
                        icon="sparkles"
                        loading={translateAllBusy}
                        onClick={() => void runTranslateAll()}
                        disabled={isNew || !keyData || !baseValueText.trim()}
                        title={
                          isNew || !keyData
                            ? 'Save the key first to translate'
                            : !baseValueText.trim()
                              ? 'Add the base value first'
                              : undefined
                        }
                      >
                        Translate all
                      </Btn>
                    </div>
                  )}

                  {/* Language tab strip */}
                  <div
                    style={{
                      display: 'flex',
                      gap: 4,
                      marginBottom: 14,
                      borderBottom: '1px solid var(--tm-border)',
                      overflowX: 'auto',
                    }}
                    role="tablist"
                  >
                    {languages.map((lang) => {
                      const val = values[lang.code] ?? {
                        value: '',
                        status: 'DRAFT',
                        isAiGenerated: false,
                      };
                      const isActive = activeLang === lang.code;
                      const filled = Boolean(val.value);
                      return (
                        <button
                          type="button"
                          key={lang.code}
                          onClick={() => setActiveLang(lang.code)}
                          aria-selected={isActive}
                          role="tab"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 7,
                            padding: '9px 13px',
                            border: 'none',
                            background: 'none',
                            cursor: 'pointer',
                            borderBottom: isActive
                              ? '2px solid var(--tm-accent)'
                              : '2px solid transparent',
                            color: isActive ? 'var(--tm-accent)' : 'var(--tm-text-2)',
                            fontSize: 13,
                            fontWeight: 600,
                            fontFamily: 'var(--tm-font)',
                            marginBottom: -1,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {lang.flag && <span>{lang.flag}</span>}
                          <span>{lang.name}</span>
                          {lang.isBase && (
                            <span
                              style={{
                                fontSize: 9.5,
                                fontWeight: 700,
                                padding: '1px 5px',
                                borderRadius: 4,
                                background: 'var(--tm-accent-light)',
                                color: 'var(--tm-accent)',
                              }}
                            >
                              BASE
                            </span>
                          )}
                          <span
                            aria-hidden
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 99,
                              background: filled ? 'var(--tm-success)' : 'var(--tm-border)',
                            }}
                          />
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
                    const val = values[lang.code] ?? {
                      value: '',
                      status: 'DRAFT' as const,
                      isAiGenerated: false,
                      aiConfidence: null,
                    };
                    const ratio = charRatio(val.value);
                    const severity = ratioSeverity(val.value);
                    const mismatch = !lang.isBase && isPlaceholderMismatch(val.value);
                    const aiState = aiByLang[lang.code] ?? emptyAiState;
                    const ratioColor =
                      severity === 'over'
                        ? 'var(--tm-danger)'
                        : severity === 'warn'
                          ? 'var(--tm-warning)'
                          : 'var(--tm-success)';
                    return (
                      <ValueEditor
                        key={lang.code}
                        lang={lang}
                        value={val}
                        enValue={baseValueText}
                        baseLang={baseLang}
                        ratio={ratio}
                        ratioColor={ratioColor}
                        inferredUiType={inferredUiType}
                        placeholderMismatch={mismatch}
                        generating={aiState.generating}
                        suggesting={aiState.suggesting}
                        suggestions={aiState.suggestions}
                        selectedTone={aiState.selectedTone}
                        glossaryDeviations={glossaryByLang[lang.code] ?? []}
                        aiEnabled={!isNew && Boolean(keyData)}
                        valueAriaLabel={t('valueAria', { lang: lang.name })}
                        valuePlaceholder={t('valuePlaceholder', { lang: lang.name })}
                        onChange={(text) =>
                          setValues((v) => ({ ...v, [lang.code]: { ...val, value: text } }))
                        }
                        onBlurBase={() => setEnBlurred(true)}
                        onGenerate={() => void runGenerate(lang.code)}
                        onSuggestions={() => void runSuggestions(lang.code)}
                        onPickSuggestion={(tone, variant) =>
                          onPickSuggestion(lang.code, tone, variant)
                        }
                        onApplyGlossary={(dev) => applyGlossary(lang.code, dev)}
                        onDismissGlossary={(dev) => dismissGlossary(lang.code, dev)}
                      />
                    );
                  })}
                </section>

                {/* Cross-language AI validation */}
                {!isNew && keyData && (
                  <section
                    style={{ borderTop: '1px solid var(--tm-border-light)', paddingTop: 16 }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12.5,
                          fontWeight: 600,
                          color: 'var(--tm-text-2)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 7,
                        }}
                      >
                        <Icon name="sparkles" size={15} color="var(--tm-ai)" />
                        Cross-language validation
                      </span>
                      <Btn
                        variant="ghost"
                        size="sm"
                        onClick={() => void runValidate()}
                        loading={validateRunning}
                        style={{ color: 'var(--tm-ai)' }}
                      >
                        Validate with AI
                      </Btn>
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

          {/* ── Footer ──────────────────────────────────────────────────── */}
          <div
            style={{
              padding: '14px 22px',
              borderTop: '1px solid var(--tm-border)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              background: 'var(--tm-surface-2)',
            }}
          >
            <Btn variant="ghost" onClick={onClose}>
              {t('discard')}
            </Btn>
            <div style={{ flex: 1 }} />
            <Btn variant="primary" icon="check" onClick={() => void handleSave()} loading={saving}>
              {isNew ? t('newTitle') : t('saveDraft')}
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
    </AppDialog>
  );
}

const errTextStyle = {
  marginTop: 6,
  fontSize: 12,
  color: 'var(--tm-danger)',
  display: 'flex',
  alignItems: 'center',
  gap: 5,
} as const;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
