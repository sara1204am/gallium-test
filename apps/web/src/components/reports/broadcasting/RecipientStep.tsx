'use client';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { SelectButton } from 'primereact/selectbutton';
import { AutoComplete, type AutoCompleteCompleteEvent } from 'primereact/autocomplete';
import type { ParameterDef } from '@ga10/shared';
import { getEntitySource, formatEntityLabel, searchEntity } from '../subscription/entity-sources';
import { mapEntityToRecipient } from './recipient-binding';
import RecipientImport, { type RecipientRow } from './RecipientImport';

export interface ExplicitRecipient {
  externalId: string;
  name: string;
  email?: string;
  extraParams?: Record<string, unknown>;
}

// What the wizard ultimately sends: a server-resolved filter OR an explicit list.
export type RecipientSelection =
  | { mode: 'filter'; source: string; filters: Record<string, string>; bindingParam: string; count: number; sampleId?: string }
  | { mode: 'explicit'; recipients: ExplicitRecipient[] };

interface EntityRow extends Record<string, unknown> { __label?: string }

export function RecipientStep({
  bindingParam,
  onChange,
}: {
  // The template's per-recipient param (with widget:'entity', source) or null.
  bindingParam: ParameterDef | null;
  onChange: (selection: RecipientSelection | null) => void;
}) {
  const t = useTranslations('reports.broadcasting.wizard');
  const source = getEntitySource(bindingParam?.source);
  const entityMode = !!(bindingParam && source);

  const [mode, setMode] = useState<'system' | 'manual'>(entityMode ? 'system' : 'manual');

  // ── System (entity filter) state ──────────────────────────────────────────
  const [status, setStatus] = useState<string>('');
  const [search, setSearch] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [sampleId, setSampleId] = useState<string | undefined>(undefined);
  const [loadingCount, setLoadingCount] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const filters = (): Record<string, string> => ({
    ...(status ? { status } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
  });

  // Live count + a sample id from the SAME list endpoint the manual search uses.
  // biome-ignore lint/correctness/useExhaustiveDependencies: debounced refetch keyed on the filter inputs only
  useEffect(() => {
    if (!entityMode || mode !== 'system' || !source) return;
    if (debounce.current) clearTimeout(debounce.current);
    setLoadingCount(true);
    debounce.current = setTimeout(async () => {
      const qs = new URLSearchParams({ limit: '1', ...filters() }).toString();
      try {
        const res = await fetch(`${source.url}?${qs}`, { headers: { Accept: 'application/json' } });
        const data = res.ok ? ((await res.json()) as { total?: number; rows?: Record<string, unknown>[] }) : {};
        setCount(data.total ?? 0);
        const firstRow = data.rows?.[0];
        const sv = firstRow ? firstRow[source.valueField] : undefined;
        setSampleId(sv != null ? String(sv) : undefined);
      } catch {
        setCount(0);
        setSampleId(undefined);
      } finally {
        setLoadingCount(false);
      }
    }, 400);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [status, search, mode, entityMode]);

  function useAllMatching() {
    if (!entityMode || !bindingParam?.source || count == null) return;
    onChange({ mode: 'filter', source: bindingParam.source, filters: filters(), bindingParam: bindingParam.name, count, sampleId });
  }

  // ── Individual add (explicit) state ───────────────────────────────────────
  const [picked, setPicked] = useState<ExplicitRecipient[]>([]);
  const [suggestions, setSuggestions] = useState<EntityRow[]>([]);

  const completeIndividual = async (e: AutoCompleteCompleteEvent) => {
    if (!source) return;
    const rows = await searchEntity(source, e.query);
    setSuggestions(rows.map((r) => ({ ...r, __label: formatEntityLabel(source.labelTemplate, r) })));
  };

  function addIndividual(row: EntityRow) {
    if (!source || !bindingParam) return;
    const mapped = mapEntityToRecipient(row, source, bindingParam);
    const next = picked.some((p) => p.externalId === mapped.externalId)
      ? picked
      : [...picked, { externalId: mapped.externalId, name: mapped.name, email: mapped.email, extraParams: mapped.binding }];
    setPicked(next);
    onChange({ mode: 'explicit', recipients: next });
  }

  function removeIndividual(id: string) {
    const next = picked.filter((p) => p.externalId !== id);
    setPicked(next);
    onChange(next.length ? { mode: 'explicit', recipients: next } : null);
  }

  // ── Manual Tabs State ─────────────────────────────────────────────────────
  const [manualTab, setManualTab] = useState<'form' | 'file'>('form');
  const [manualForm, setManualForm] = useState<Partial<ExplicitRecipient>>({});

  function handleAddManual() {
    if (!manualForm.externalId?.trim() || !manualForm.name?.trim()) return;
    const r: ExplicitRecipient = {
      externalId: manualForm.externalId.trim(),
      name: manualForm.name.trim(),
      email: manualForm.email?.trim() || undefined,
    };
    const next = picked.some((p) => p.externalId === r.externalId)
      ? picked
      : [...picked, r];
    setPicked(next);
    onChange({ mode: 'explicit', recipients: next });
    setManualForm({});
  }

  // ── Manual / CSV ──────────────────────────────────────────────────────────
  function onCsv(rows: RecipientRow[]) {
    const recipients: ExplicitRecipient[] = rows.map((r) => ({
      externalId: r.externalId,
      name: r.name,
      email: r.email,
      // For an entity report, the binding value is the recipient's externalId.
      extraParams: bindingParam ? { [bindingParam.name]: r.externalId, ...(r.extraParams ?? {}) } : r.extraParams,
    }));
    onChange(recipients.length ? { mode: 'explicit', recipients } : null);
  }

  const withEmail = picked.filter((p) => p.email).length;

  return (
    <div className="space-y-4">
      {entityMode && (
        <SelectButton
          value={mode}
          onChange={(e) => { if (e.value) { setMode(e.value as 'system' | 'manual'); onChange(null); } }}
          options={[
            { label: t('recipientsSystem'), value: 'system' },
            { label: t('recipientsManual'), value: 'manual' },
          ]}
          className="text-xs"
        />
      )}

      {entityMode && mode === 'system' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-[var(--color-muted)]">{t('filterStatus')}</label>
              <Dropdown
                value={status}
                onChange={(e) => setStatus((e.value as string) ?? '')}
                options={[
                  { label: t('statusAll'), value: '' },
                  { label: t('statusActive'), value: 'active' },
                  { label: t('statusInactive'), value: 'inactive' },
                ]}
                className="w-full text-sm"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-[var(--color-muted)]">{t('filterSearch')}</label>
              <InputText value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('filterSearchPlaceholder')} className="w-full text-sm" />
            </div>
          </div>

          <div className="rounded-md border border-[var(--color-border)] p-3 text-sm flex items-center justify-between">
            <span className="text-[var(--color-muted)]">
              {loadingCount ? <i className="pi pi-spin pi-spinner mr-2" /> : null}
              {count == null ? '—' : t('matchCount', { count })}
            </span>
            <Button
              label={count != null ? t('useAll', { count }) : t('useAllPlain')}
              size="small"
              disabled={!count}
              onClick={useAllMatching}
            />
          </div>
          <p className="text-xs text-[var(--color-faint)]">{t('officeScopeNote')}</p>

          {/* Optional: pick specific ones instead of all */}
          <details className="text-sm">
            <summary className="cursor-pointer text-[var(--color-muted)]">{t('pickSpecific')}</summary>
            <div className="mt-2 space-y-2">
              <AutoComplete
                suggestions={suggestions}
                completeMethod={(e) => { void completeIndividual(e); }}
                field="__label"
                delay={300}
                dropdown
                placeholder={t('addRecipientSearch')}
                className="w-full text-sm"
                inputClassName="w-full text-sm"
                onChange={(e) => { if (e.value && typeof e.value === 'object') addIndividual(e.value as EntityRow); }}
              />
              {picked.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs text-[var(--color-muted)]">{t('selectedCount', { count: picked.length, withEmail })}</p>
                  <ul className="max-h-40 overflow-auto text-xs">
                    {picked.map((p) => (
                      <li key={p.externalId} className="flex items-center justify-between border-b py-1">
                        <span>{p.name} {p.email ? <span className="text-[var(--color-faint)]">· {p.email}</span> : <span className="text-[var(--color-warning)]">· {t('noEmail')}</span>}</span>
                        <Button icon="pi pi-times" text size="small" severity="danger" onClick={() => removeIndividual(p.externalId)} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </details>
        </div>
      )}

      {(!entityMode || mode === 'manual') && (
        <div className="space-y-4">
          <div style={{ display: 'flex', borderBottom: '1px solid var(--color-border, #e5e7eb)', gap: 0 }}>
            {(['form', 'file'] as const).map((tType) => (
              <button
                key={tType}
                type="button"
                onClick={() => setManualTab(tType)}
                style={{
                  padding: '8px 18px',
                  fontSize: 13,
                  fontWeight: manualTab === tType ? 600 : 400,
                  color: manualTab === tType ? 'var(--color-primary, #2563eb)' : 'var(--color-muted, #6b7280)',
                  borderBottom: `2px solid ${manualTab === tType ? 'var(--color-primary, #2563eb)' : 'transparent'}`,
                  background: 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                  marginBottom: -1,
                }}
              >
                <i className={`pi ${tType === 'form' ? 'pi-pencil' : 'pi-file-import'}`} style={{ marginRight: 6 }} />
                {tType === 'form' ? t('manualEntryTab') : t('importFileTab')}
              </button>
            ))}
          </div>
          
          {manualTab === 'form' && (
            <div className="border border-[var(--color-border)] rounded-xl p-5 bg-[var(--color-surface)] shadow-sm space-y-4">
               <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                       <label className="text-xs font-semibold text-[var(--color-fg)]">externalId <span className="text-[var(--color-danger)]">*</span></label>
                       <InputText value={manualForm.externalId || ''} onChange={(e) => setManualForm({...manualForm, externalId: e.target.value})} className="p-2.5 text-sm" placeholder={t('manualExternalIdPlaceholder')} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                       <label className="text-xs font-semibold text-[var(--color-fg)]">name <span className="text-[var(--color-danger)]">*</span></label>
                       <InputText value={manualForm.name || ''} onChange={(e) => setManualForm({...manualForm, name: e.target.value})} className="p-2.5 text-sm" placeholder={t('manualNamePlaceholder')} />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                     <label className="text-xs font-semibold text-[var(--color-fg)]">email <span className="text-[var(--color-faint)] font-normal">{t('optionalSuffix')}</span></label>
                     <InputText value={manualForm.email || ''} onChange={(e) => setManualForm({...manualForm, email: e.target.value})} className="p-2.5 text-sm" placeholder={t('manualEmailPlaceholder')} />
                  </div>
                  <Button
                    label={t('addToListButton')}
                    icon="pi pi-plus" 
                    size="small" 
                    className="w-full mt-2 font-semibold" 
                    onClick={handleAddManual} 
                    disabled={!manualForm.externalId?.trim() || !manualForm.name?.trim()} 
                  />
               </div>
            </div>
          )}

          {manualTab === 'file' && (
             <RecipientImport onImport={onCsv} />
          )}

          {picked.length > 0 && manualTab === 'form' && (
             <div className="space-y-2 mt-2">
                <p className="text-sm font-semibold text-[var(--color-fg)]">{t('selectedCount', { count: picked.length, withEmail })}</p>
                <ul className="max-h-60 overflow-auto text-sm border border-[var(--color-border)] rounded-xl divide-y divide-[var(--color-border)] bg-[var(--color-surface)] shadow-sm">
                  {picked.map((p) => (
                    <li key={p.externalId} className="flex items-center justify-between py-2.5 px-4 hover:bg-[var(--color-surface-2)] transition-colors">
                      <span className="font-medium text-[var(--color-fg)]">{p.name} <span className="font-normal text-xs font-mono ml-2 text-[var(--color-faint)]">({p.externalId})</span> {p.email ? <span className="text-[var(--color-muted)] font-normal ml-2">· {p.email}</span> : <span className="text-[var(--color-warning)] font-normal ml-2">· {t('noEmail')}</span>}</span>
                      <Button icon="pi pi-times" text size="small" severity="danger" onClick={() => removeIndividual(p.externalId)} className="w-8 h-8 p-0" />
                    </li>
                  ))}
                </ul>
             </div>
          )}

          {bindingParam && <p className="text-xs text-[var(--color-warning)]">{t('manualEntityWarning')}</p>}
        </div>
      )}
    </div>
  );
}
