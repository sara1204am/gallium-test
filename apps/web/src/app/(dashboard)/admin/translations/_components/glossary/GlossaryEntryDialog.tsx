'use client';

import { useEffect, useState } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputSwitch } from 'primereact/inputswitch';
import { Btn } from '../ui';
import {
  createGlossaryEntry,
  updateGlossaryEntry,
  type GlossaryEntry,
} from '@/lib/api/translations';
import { useTranslations } from 'next-intl';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';

export interface GlossaryEntryDialogProps {
  open: boolean;
  entry: GlossaryEntry | null;
  languages: Array<{ code: string; name: string; flag: string | null; isBase: boolean }>;
  onClose: () => void;
  onSaved: () => void;
}

export function GlossaryEntryDialog({
  open,
  entry,
  languages,
  onClose,
  onSaved,
}: GlossaryEntryDialogProps) {
  const toastRef = useTranslationsToast();
  const tG = useTranslations('translationManager.glossary');
  const [term, setTerm] = useState('');
  const [description, setDescription] = useState('');
  const [isMandatory, setIsMandatory] = useState(false);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTerm(entry?.term ?? '');
    setDescription(entry?.description ?? '');
    setIsMandatory(entry?.isMandatory ?? false);
    setTranslations({ ...(entry?.translations ?? {}) });
  }, [open, entry]);

  const onSave = async () => {
    if (!term.trim()) {
      toastRef.current?.show({
        severity: 'warn',
        summary: 'Term is required',
        life: 2500,
      });
      return;
    }
    setSaving(true);
    try {
      if (entry) {
        await updateGlossaryEntry(entry.id, {
          term: term.trim(),
          description: description.trim() || null,
          isMandatory,
          translations,
        });
      } else {
        await createGlossaryEntry({
          term: term.trim(),
          description: description.trim() || null,
          isMandatory,
          translations,
        });
      }
      toastRef.current?.show({
        severity: 'success',
        summary: entry ? 'Entry updated' : 'Entry created',
        detail: term,
        life: 2500,
      });
      onSaved();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Save failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppDialog
      header={entry ? `Edit glossary entry · ${entry.term}` : 'New glossary entry'}
      visible={open}
      onHide={onClose}
      style={{ width: 'min(640px, 92vw)' }}
      modal
      dismissableMask
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '4px 0' }}>
        <div>
          <label
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--tm-text-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              display: 'block',
              marginBottom: 6,
            }}
          >
            Term (unique)
          </label>
          <InputText
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
            placeholder="e.g. Beneficiary"
            maxLength={255}
          />
        </div>
        <div>
          <label
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--tm-text-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              display: 'block',
              marginBottom: 6,
            }}
          >
            Description
          </label>
          <InputTextarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            style={{ width: '100%' }}
            placeholder="Where this term appears + any tone constraints."
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <InputSwitch checked={isMandatory} onChange={(e) => setIsMandatory(Boolean(e.value))} />
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tm-text)' }}>{tG('mandatory')}</div>
            <div style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>
              If on, AI must use this term in generations; deviations are flagged inline.
            </div>
          </div>
        </div>

        <fieldset
          style={{
            border: '1px solid var(--tm-border-light)',
            borderRadius: 8,
            padding: 12,
            margin: 0,
          }}
        >
          <legend
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--tm-text-3)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              padding: '0 4px',
            }}
          >
            Translations
          </legend>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {languages.map((lang) => (
              <div key={lang.code} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    fontSize: 12,
                    fontFamily: 'var(--tm-mono)',
                    width: 60,
                    color: 'var(--tm-text-2)',
                  }}
                >
                  {lang.flag} {lang.code}
                </span>
                <InputText
                  value={translations[lang.code] ?? ''}
                  onChange={(e) =>
                    setTranslations((s) => ({ ...s, [lang.code]: e.target.value }))
                  }
                  placeholder={`${lang.name} translation`}
                  style={{ flex: 1 }}
                  maxLength={500}
                />
              </div>
            ))}
          </div>
        </fieldset>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Btn variant="ghost" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant="primary" icon="check" onClick={() => void onSave()} loading={saving}>
            {entry ? 'Save changes' : 'Create entry'}
          </Btn>
        </div>
      </div>
    </AppDialog>
  );
}
