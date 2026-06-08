'use client';

import type React from 'react';
import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import type { CatalogItemRow } from './types';
import { LOCALE_CONFIG, type Locale } from '@/hooks/useCatalogTranslation';

interface AiTranslateAllModalProps {
  open: boolean;
  items: CatalogItemRow[];
  defaultFrom: Locale;
  defaultTo: Locale;
  onClose: () => void;
  onApply: (toLang: Locale, mapping: Record<string, string>) => void;
  translate: (input: { text: string; sourceLang: Locale; targetLocales: Locale[] }) => Promise<Record<string, string>>;
}

export function AiTranslateAllModal(props: AiTranslateAllModalProps): React.ReactElement | null {
  const { open, items, defaultFrom, defaultTo, onClose, onApply, translate } = props;
  const t = useTranslations('dashboardPages');

  const [fromLang, setFromLang] = useState<Locale>(defaultFrom);
  const [toLang, setToLang] = useState<Locale>(defaultTo);
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFromLang(defaultFrom);
      setToLang(defaultTo);
      setOverwrite(false);
      setBusy(false);
      setError(null);
    }
  }, [open, defaultFrom, defaultTo]);

  const langOptions = (Object.entries(LOCALE_CONFIG) as [Locale, { label: string; flag: string }][]).map(
    ([code, cfg]) => ({
      label: `${cfg.flag}  ${cfg.label} (${code})`,
      value: code,
    }),
  );

  const sourceCount = items.filter((i) => i.labelTranslations?.[fromLang]?.trim()).length;
  const targetMissing = items.filter((i) => !i.labelTranslations?.[toLang]?.trim()).length;

  async function run() {
    if (fromLang === toLang) {
      setError(t('catalogs.workbench.aiSameLangError'));
      return;
    }

    const toTranslate = overwrite
      ? items.filter((i) => i.labelTranslations?.[fromLang]?.trim())
      : items.filter((i) => i.labelTranslations?.[fromLang]?.trim() && !i.labelTranslations?.[toLang]?.trim());

    if (!toTranslate.length) {
      setError(t('catalogs.workbench.aiNothingToTranslate'));
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const mapping: Record<string, string> = {};
      for (const item of toTranslate) {
        const sourceLabel = item.labelTranslations![fromLang]!;
        const result = await translate({ text: sourceLabel, sourceLang: fromLang, targetLocales: [toLang] });
        if (result[toLang]) {
          mapping[item.id] = result[toLang];
        }
      }
      onApply(toLang, mapping);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const footer = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <Button
        label={t('catalogs.workbench.cancel')}
        icon="pi pi-times"
        text
        disabled={busy}
        onClick={onClose}
      />
      <Button
        label={busy ? t('catalogs.workbench.aiRunning') : t('catalogs.workbench.aiApply')}
        icon={busy ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
        disabled={busy}
        className="btn-ai"
        onClick={run}
      />
    </div>
  );

  return (
    <Dialog
      visible={open}
      onHide={() => { if (!busy) onClose(); }}
      header={
        <span>
          <i className="pi pi-language" style={{ marginRight: 8 }} />
          {t('catalogs.workbench.aiTranslateAll')}
        </span>
      }
      style={{ width: 480, maxWidth: '95vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      <div className="ai-lang-pair-row" style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14 }}>
        <div style={{ flex: 1 }}>
          <label className="field-label">{t('catalogs.workbench.aiFrom')}</label>
          <Dropdown
            value={fromLang}
            options={langOptions}
            onChange={(e) => setFromLang(e.value as Locale)}
            style={{ width: '100%' }}
          />
          <div style={{ marginTop: 6, fontSize: 11.5, color: '#6b7280' }}>
            <span className="p-tag p-tag-info p-tag-rounded">
              {sourceCount} {t('catalogs.workbench.aiItemsWithSource')}
            </span>
          </div>
        </div>

        <i className="pi pi-arrow-right" style={{ marginTop: 24, color: '#9ca3af' }} />

        <div style={{ flex: 1 }}>
          <label className="field-label">{t('catalogs.workbench.aiTo')}</label>
          <Dropdown
            value={toLang}
            options={langOptions}
            onChange={(e) => setToLang(e.value as Locale)}
            style={{ width: '100%' }}
          />
          <div style={{ marginTop: 6, fontSize: 11.5, color: '#6b7280' }}>
            <span className="p-tag p-tag-warning p-tag-rounded">
              {targetMissing} {t('catalogs.workbench.aiItemsMissing')}
            </span>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: 10,
          background: '#fafbfd',
          borderRadius: 8,
          border: '1px solid #e5e7eb',
        }}
      >
        <Checkbox
          inputId="ovw"
          checked={overwrite}
          onChange={(e) => setOverwrite(!!e.checked)}
          disabled={busy}
        />
        <label htmlFor="ovw" style={{ fontSize: 13, cursor: 'pointer', userSelect: 'none' }}>
          {t('catalogs.workbench.aiOverwrite')}
        </label>
      </div>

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

      <div style={{ marginTop: 12, color: '#6b7280', fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}>
        <i className="pi pi-info-circle" style={{ fontSize: 11 }} />
        {t('catalogs.workbench.aiHint')}
      </div>
    </Dialog>
  );
}
