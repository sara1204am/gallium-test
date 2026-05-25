'use client';

import type React from 'react';
import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import { InputNumber } from 'primereact/inputnumber';
import { Checkbox } from 'primereact/checkbox';
import { ProgressSpinner } from 'primereact/progressspinner';
import type { CatalogRow, CatalogItemRow } from './types';
import { LOCALE_CONFIG, type Locale } from '@/hooks/useCatalogTranslation';

interface AiSuggestItemsModalProps {
  open: boolean;
  catalog: CatalogRow;
  parentCatalog: CatalogRow | null;
  parentItems: CatalogItemRow[];
  initialParentItemId: string | null;
  targetLocales: Locale[];
  onClose: () => void;
  onApply: (
    items: { code: string; parentItemId: string | null; labelTranslations: Record<string, string> }[],
  ) => void;
  suggest: (input: {
    parentItemId?: string;
    count: number;
    targetLocales: Locale[];
  }) => Promise<{ code: string; labels: Record<string, string> }[]>;
}

interface Suggestion {
  code: string;
  labels: Record<string, string>;
}

export function AiSuggestItemsModal(props: AiSuggestItemsModalProps): React.ReactElement | null {
  const {
    open,
    parentCatalog,
    parentItems,
    initialParentItemId,
    targetLocales,
    onClose,
    onApply,
    suggest,
  } = props;
  const t = useTranslations('dashboardPages');

  const [selectedParentId, setSelectedParentId] = useState<string | null>(
    initialParentItemId ?? (parentItems[0]?.id ?? null),
  );
  const [count, setCount] = useState(5);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedParentId(initialParentItemId ?? (parentItems[0]?.id ?? null));
      setCount(5);
      setSuggestions([]);
      setSelected({});
      setBusy(false);
      setError(null);
    }
  }, [open, initialParentItemId, parentItems]);

  async function generate() {
    setBusy(true);
    setError(null);
    setSuggestions([]);
    setSelected({});
    const safeCount = Math.min(Math.max(Math.round(count), 1), 20);
    try {
      const result = await suggest({
        parentItemId: selectedParentId ?? undefined,
        count: safeCount,
        targetLocales,
      });
      const cleaned: Suggestion[] = result
        .filter((r) => r && r.code)
        .map((r) => ({
          code: String(r.code)
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '-'),
          labels: r.labels ?? {},
        }));
      const sel: Record<number, boolean> = {};
      cleaned.forEach((_, i) => { sel[i] = true; });
      setSuggestions(cleaned);
      setSelected(sel);
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      setError(
        raw === 'parent_item_not_found'
          ? t('catalogs.workbench.errorParentItemNotFound')
          : raw,
      );
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    const toAdd = suggestions
      .filter((_, i) => selected[i])
      .map((s) => ({
        code: s.code,
        parentItemId: parentCatalog ? selectedParentId : null,
        labelTranslations: s.labels,
      }));
    onApply(toAdd);
  }

  const parentOpts = parentItems.map((p) => ({
    label: p.label ?? p.code,
    value: p.id,
  }));

  const selectedCount = Object.values(selected).filter(Boolean).length;

  const footer = (
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
      <div className="dim" style={{ fontSize: 12 }}>
        {suggestions.length > 0 && (
          <span>
            {selectedCount} / {suggestions.length}{' '}
            {t('catalogs.workbench.aiSelected')}
          </span>
        )}
      </div>
      <div className="ai-suggest-footer-btns">
        <Button
          label={t('catalogs.workbench.cancel')}
          icon="pi pi-times"
          text
          disabled={busy}
          onClick={onClose}
        />
        {suggestions.length === 0 ? (
          <Button
            label={busy ? t('catalogs.workbench.aiRunning') : t('catalogs.workbench.aiGenerate')}
            icon={busy ? 'pi pi-spin pi-spinner' : 'pi pi-bolt'}
            disabled={busy || (parentCatalog !== null && !selectedParentId)}
            className="btn-ai"
            onClick={generate}
          />
        ) : (
          <>
            <Button
              label={t('catalogs.workbench.aiGenerateAgain')}
              icon="pi pi-refresh"
              outlined
              severity="help"
              disabled={busy}
              onClick={generate}
            />
            <Button
              label={t('catalogs.workbench.aiApply')}
              icon="pi pi-check"
              disabled={busy || selectedCount === 0}
              onClick={apply}
            />
          </>
        )}
      </div>
    </div>
  );

  return (
    <Dialog
      visible={open}
      onHide={() => { if (!busy) onClose(); }}
      header={
        <span>
          <i className="pi pi-bolt" style={{ marginRight: 8 }} />
          {t('catalogs.workbench.aiSuggestItems')}
        </span>
      }
      style={{ width: 640, maxWidth: '95vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', marginBottom: 14 }}>
        {parentCatalog && (
          <div style={{ flex: 1 }}>
            <label className="field-label">
              {t('catalogs.workbench.aiPickParent')}{' '}
              {(parentCatalog.name ?? parentCatalog.code).toLowerCase()}
            </label>
            <Dropdown
              value={selectedParentId}
              options={parentOpts}
              onChange={(e) => setSelectedParentId(e.value as string)}
              optionLabel="label"
              optionValue="value"
              filter
              placeholder="…"
              style={{ width: '100%' }}
            />
          </div>
        )}
        <div style={{ width: 130 }}>
          <label className="field-label">{t('catalogs.workbench.aiHowMany')}</label>
          <InputNumber
            value={count}
            onValueChange={(e) => setCount(e.value ?? 1)}
            min={1}
            max={20}
            showButtons
            buttonLayout="horizontal"
            style={{ width: '100%' }}
            inputStyle={{ textAlign: 'center', width: '100%' }}
          />
        </div>
      </div>

      {busy && suggestions.length === 0 && (
        <div style={{ padding: 24, textAlign: 'center' }}>
          <ProgressSpinner style={{ width: 32, height: 32 }} strokeWidth="3" />
          <div style={{ marginTop: 12, color: '#6b7280', fontSize: 13 }}>
            {t('catalogs.workbench.aiRunning')}
          </div>
        </div>
      )}

      {suggestions.length > 0 && (
        <div
          style={{
            border: '1px solid #e5e7eb',
            borderRadius: 8,
            background: '#fff',
            maxHeight: 320,
            overflow: 'auto',
          }}
        >
          {suggestions.map((s, i) => (
            <div key={`${s.code}-${i}`} className="suggestion-row" style={{ padding: '10px 12px' }}>
              <Checkbox
                inputId={`sg-${i}`}
                checked={!!selected[i]}
                onChange={(e) => setSelected((prev) => ({ ...prev, [i]: !!e.checked }))}
              />
              <span className="sg-value">{s.code}</span>
              <span className="sg-label">
                {s.labels.es ??
                  s.labels.en ??
                  (Object.values(s.labels).find((v) => v) ?? '—')}
              </span>
              <span className="sg-langs">
                {targetLocales.map((locale) => {
                  const cfg = LOCALE_CONFIG[locale];
                  const hasLabel = !!(s.labels[locale]?.trim());
                  return (
                    <span
                      key={locale}
                      title={`${cfg.label}: ${s.labels[locale] ?? '(missing)'}`}
                      className={hasLabel ? undefined : 'dim'}
                      style={{ width: 18, textAlign: 'center', display: 'inline-block' }}
                    >
                      {cfg.flag}
                    </span>
                  );
                })}
              </span>
            </div>
          ))}
        </div>
      )}

      {!busy && suggestions.length === 0 && !error && (
        <div
          style={{
            padding: '28px 16px',
            textAlign: 'center',
            color: '#6b7280',
            border: '1px dashed #e5e7eb',
            borderRadius: 8,
            background: '#fafbfd',
          }}
        >
          <i
            className="pi pi-sparkles"
            style={{ fontSize: 24, color: '#a855f7', display: 'block', marginBottom: 8 }}
          />
          {t('catalogs.workbench.aiPlaceholder')}
        </div>
      )}

      {error && (
        <div
          style={{
            marginTop: 12,
            color: '#b91c1c',
            background: '#fee2e2',
            padding: '8px 10px',
            borderRadius: 6,
            fontSize: 12.5,
          }}
        >
          <i className="pi pi-exclamation-circle" style={{ marginRight: 6 }} />
          {error}
        </div>
      )}
    </Dialog>
  );
}
