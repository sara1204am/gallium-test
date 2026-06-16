'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { Dropdown } from 'primereact/dropdown';
import { downloadExport } from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { Btn, Icon, type IconName } from '../ui';

export interface ExportMenuProps {
  open: boolean;
  onClose: () => void;
  languages: Array<{ code: string; name: string }>;
}

type ExportMode = 'published' | 'draft' | 'single' | 'zip';

/**
 * P1-8: export is now a centered modal (not an OverlayPanel) with radio-card
 * format choices, mirroring `tm-modals.jsx`'s export dialog. Mobile-usable —
 * inherits the `.tm-modal-panel` fullscreen rules at ≤767px.
 */
export function ExportMenu({ open, onClose, languages }: ExportMenuProps) {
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
      toastRef.current?.show({
        severity: 'success',
        summary: t('toastExported'),
        detail: filename,
        life: 2500,
      });
      onClose();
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

  const FORMAT_CARDS: Array<{ value: ExportMode; icon: IconName; label: string; hint: string }> = [
    {
      value: 'published',
      icon: 'check',
      label: t('optionPublishedOnly'),
      hint: t('cardPublishedHint'),
    },
    { value: 'draft', icon: 'clock', label: t('optionDraftState'), hint: t('cardDraftHint') },
    { value: 'zip', icon: 'download', label: t('optionAllLanguagesZip'), hint: t('cardZipHint') },
    { value: 'single', icon: 'book', label: t('optionSingleLanguage'), hint: t('cardSingleHint') },
  ];

  return (
    <AppDialog
      header={t('title')}
      visible={open}
      onHide={onClose}
      modal
      dismissableMask
      blockScroll
      className="tm-root tm-modal-panel"
      style={{ width: 480, maxWidth: '95vw' }}
      aria-modal="true"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '8px 4px' }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            color: 'var(--tm-text-3)',
          }}
        >
          {t('optionsHeader')}
        </div>
        <div
          role="radiogroup"
          aria-label={t('optionsHeader')}
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}
        >
          {FORMAT_CARDS.map((card) => {
            const selected = mode === card.value;
            return (
              // biome-ignore lint/a11y/useSemanticElements: radio-card with rich children (icon + label + hint); native <input type="radio"> cannot wrap this content
              <button
                key={card.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setMode(card.value)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 0,
                  padding: 15,
                  borderRadius: 12,
                  border: selected ? '1px solid var(--tm-accent)' : '1px solid var(--tm-border)',
                  background: selected ? 'var(--tm-accent-tint)' : 'var(--tm-surface)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontFamily: 'var(--tm-font)',
                  transition: 'border-color 0.12s, background 0.12s',
                }}
              >
                <Icon name={card.icon} size={22} color="var(--tm-accent)" style={{ marginBottom: 10 }} />
                <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--tm-text)' }}>
                  {card.label}
                </span>
                <span
                  style={{ fontSize: 12, color: 'var(--tm-text-3)', marginTop: 3, lineHeight: 1.4 }}
                >
                  {card.hint}
                </span>
              </button>
            );
          })}
        </div>
        {mode === 'single' && (
          <Dropdown
            value={lang}
            onChange={(e) => setLang(e.value)}
            options={languages.map((l) => ({ label: l.name, value: l.code }))}
            aria-label={t('optionSingleLanguage')}
            style={{ width: '100%' }}
          />
        )}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            paddingTop: 14,
            borderTop: '1px solid var(--tm-border)',
          }}
        >
          <Btn variant="ghost" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <div style={{ flex: 1 }} />
          <Btn variant="primary" icon="download" onClick={() => void handleExport()} loading={busy}>
            {t('download')}
          </Btn>
        </div>
      </div>
    </AppDialog>
  );
}
