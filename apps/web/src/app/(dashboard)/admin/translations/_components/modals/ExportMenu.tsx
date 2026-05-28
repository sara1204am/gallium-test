'use client';

import { forwardRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { OverlayPanel } from 'primereact/overlaypanel';
import { RadioButton } from 'primereact/radiobutton';
import { Dropdown } from 'primereact/dropdown';
import { downloadExport } from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { Btn } from '../ui';

export interface ExportMenuProps {
  languages: Array<{ code: string; name: string }>;
}

type ExportMode = 'published' | 'draft' | 'single' | 'zip';

export const ExportMenu = forwardRef<OverlayPanel, ExportMenuProps>(function ExportMenu({ languages }, ref) {
  const t = useTranslations('translationManager.modals.export');
  const toastRef = useTranslationsToast();
  const [mode, setMode] = useState<ExportMode>('published');
  const [lang, setLang] = useState<string>(languages[0]?.code ?? 'en');
  const [busy, setBusy] = useState(false);

  const handleExport = async () => {
    setBusy(true);
    try {
      const opts: Parameters<typeof downloadExport>[0] =
        mode === 'single'
          ? { status: 'published', format: 'single', lang }
          : mode === 'zip'
          ? { status: 'published', format: 'zip' }
          : { status: mode, format: 'zip' };
      const { blob, filename } = await downloadExport(opts);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toastRef.current?.show({ severity: 'success', summary: t('toastExported'), detail: filename, life: 2500 });
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toastFailed'),
        detail: e instanceof Error ? e.message : t('toastUnknown'),
        life: 4000,
      });
    } finally {
      setBusy(false);
    }
  };

  const Option = ({ value, label }: { value: ExportMode; label: string }) => (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 0',
        cursor: 'pointer',
        fontSize: 13,
        color: 'var(--tm-text)',
      }}
    >
      <RadioButton inputId={`exp-${value}`} value={value} checked={mode === value} onChange={(e) => setMode(e.value as ExportMode)} />
      {label}
    </label>
  );

  return (
    <OverlayPanel ref={ref} style={{ width: 320 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tm-text-3)', marginBottom: 8 }}>{t('optionsHeader')}</div>
      <Option value="published" label={t('optionPublishedOnly')} />
      <Option value="draft" label={t('optionDraftState')} />
      <Option value="zip" label={t('optionAllLanguagesZip')} />
      <Option value="single" label={t('optionSingleLanguage')} />
      {mode === 'single' && (
        <div style={{ marginTop: 6, marginLeft: 28 }}>
          <Dropdown
            value={lang}
            onChange={(e) => setLang(e.value)}
            options={languages.map((l) => ({ label: l.name, value: l.code }))}
            style={{ width: '100%' }}
          />
        </div>
      )}
      <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
        <Btn variant="primary" icon="download" onClick={() => void handleExport()} loading={busy}>
          {t('download')}
        </Btn>
      </div>
    </OverlayPanel>
  );
});
