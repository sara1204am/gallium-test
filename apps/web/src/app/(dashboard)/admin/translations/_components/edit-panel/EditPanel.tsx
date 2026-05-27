'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sidebar } from 'primereact/sidebar';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputSwitch } from 'primereact/inputswitch';
import { TabView, TabPanel } from 'primereact/tabview';
import {
  checkUnique,
  createKey,
  getKey,
  updateKey,
  type ApiKey,
  type ApiKeyValue,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { useRecentlyEdited } from '../../_hooks/useRecentlyEdited';
import { Btn, AIBadge, StatusTag, Icon, KeyPathDisplay } from '../ui';
import type { StatusTagValue } from '../ui';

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
}

function toValueDraft(v: ApiKeyValue | undefined): ValueDraft {
  return {
    value: v?.value ?? '',
    status: v?.status ?? 'DRAFT',
    isAiGenerated: v?.isAiGenerated ?? false,
  };
}

export function EditPanel({ open, keyId, languages, onClose, onSaved }: EditPanelProps) {
  const toastRef = useTranslationsToast();
  const push = useRecentlyEdited((s) => s.push);
  const isNew = keyId === 'new';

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

  const baseLang = useMemo(() => languages.find((l) => l.isBase) ?? languages[0], [languages]);

  // Load key data on open.
  useEffect(() => {
    if (!open || !keyId) return;
    const seed = () => {
      const empty: Record<string, ValueDraft> = {};
      for (const l of languages) empty[l.code] = { value: '', status: 'DRAFT', isAiGenerated: false };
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
    };
    if (isNew) {
      seed();
      return;
    }
    setLoading(true);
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
        toastRef.current?.show({ severity: 'success', summary: 'Saved', detail: 'Key created.', life: 3000 });
      } else if (keyData) {
        saved = await updateKey(keyData.id, payload);
        toastRef.current?.show({ severity: 'success', summary: 'Saved', detail: 'Key updated.', life: 3000 });
      } else {
        return;
      }
      push({ id: saved.id, keyPath: saved.keyPath, status: saved.status });
      onSaved();
      onClose();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Save failed',
        detail: e instanceof Error ? e.message : 'Unknown error',
        life: 4000,
      });
    } finally {
      setSaving(false);
    }
  }, [baseLang, keyPath, keyPathError, keyPathTaken, codeTaken, values, code, description, isShared, isNew, keyData, push, onSaved, onClose, toastRef]);

  const charRatio = (text: string): { ratio: string; ok: boolean } | null => {
    const en = values[baseLang?.code ?? 'en']?.value ?? '';
    if (!en || !text) return null;
    const ratio = (text.length / en.length).toFixed(1);
    const r = parseFloat(ratio);
    return { ratio, ok: r >= 0.5 && r <= 2.0 };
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
    <Sidebar
      visible={open}
      position="right"
      onHide={onClose}
      style={{ width: '600px', maxWidth: '100vw' }}
      blockScroll
      dismissable
    >
      {loading && (
        <div style={{ padding: 24, color: 'var(--tm-text-3)', fontSize: 13 }}>Loading…</div>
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
                  }}
                >
                  {isNew ? 'New translation key' : keyData?.keyPath ?? '—'}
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
                    Changes saved as draft
                  </span>
                </div>
              </div>
            </div>
            <TabView
              activeIndex={activeTab === 'translation' ? 0 : 1}
              onTabChange={(e) => setActiveTab(e.index === 0 ? 'translation' : 'history')}
              style={{ marginTop: 12 }}
            >
              <TabPanel header="Translation" />
              <TabPanel header="History" />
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
                      <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}>
                        keyPath
                      </label>
                      <InputText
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
                          This keyPath is already in use.
                        </div>
                      )}
                    </div>
                    <div>
                      <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}>
                        Code (optional)
                      </label>
                      <InputText
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        invalid={codeTaken}
                        style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
                        placeholder="Auto-derived from keyPath"
                      />
                      {codeTaken && (
                        <div style={{ color: 'var(--tm-danger)', fontSize: 11, marginTop: 4 }}>
                          This code is already in use.
                        </div>
                      )}
                    </div>
                    <div>
                      <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--tm-text-3)', display: 'block', marginBottom: 4 }}>
                        Description (optional)
                      </label>
                      <InputTextarea
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={2}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--tm-text-2)' }}>Shared translation</span>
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
                  </div>

                  {languages.map((lang) => {
                    if (activeLang !== lang.code) return null;
                    const val = values[lang.code] ?? { value: '', status: 'DRAFT', isAiGenerated: false };
                    const ratio = charRatio(val.value);
                    const mismatch = !lang.isBase && isPlaceholderMismatch(val.value);
                    const enValue = values[baseLang?.code ?? 'en']?.value ?? '';
                    return (
                      <div key={lang.code} style={{ padding: '14px 0 0' }}>
                        <InputTextarea
                          value={val.value}
                          onChange={(e) =>
                            setValues((v) => ({ ...v, [lang.code]: { ...val, value: e.target.value } }))
                          }
                          rows={4}
                          style={{ width: '100%' }}
                          placeholder={lang.isBase ? 'Enter the base translation…' : `Enter ${lang.name} translation…`}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                          <StatusTag status={val.status} small />
                          {val.isAiGenerated && <AIBadge />}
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
                            <span style={{ fontSize: 11, color: ratio.ok ? 'var(--tm-text-3)' : '#b45309', marginLeft: 'auto' }}>
                              {val.value.length} chars · {ratio.ratio}× EN{!ratio.ok && ' ⚠️'}
                            </span>
                          )}
                        </div>
                        {!lang.isBase && (
                          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                            <Btn variant="outline" icon="sparkles" disabled title="Coming in Phase 3">
                              Generate with AI
                            </Btn>
                            <Btn variant="outline" icon="layers" disabled title="Coming in Phase 3">
                              Suggestions
                            </Btn>
                          </div>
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
    </Sidebar>
  );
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
      const csrf = document.cookie.split(';').find((c) => c.trim().startsWith('zn45_csrf='))?.split('=')[1];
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
