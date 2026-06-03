'use client';

/**
 * QuickAddDialog — Fast creation of a child office.
 * Ported from prototype tmp/offices/office/offices-tree.jsx lines 100-153, spec §7.7.
 *
 * Layout (400 px PrimeReact Dialog):
 *  - Header: "Quick-add under {parentName}" or "Quick-add"
 *  - Body:   code (monospace, required, forced uppercase), name (optional), typeId (dropdown)
 *  - Footer: Cancel (ghost) + Add office (primary, shows "Adding…" + loading when pending)
 *
 * Validation: code required → format check → uniqueness check (uppercase-compare).
 * The actual create mutation is wired by the orchestrator — this component calls `onAdd`.
 */

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import type { OfficeType } from '@/lib/api/office';
import { OFFICE_TYPE_OPTIONS } from '@/components/offices/office-types';

// ─── Props ────────────────────────────────────────────────────────────────────

export interface QuickAddDialogProps {
  visible: boolean;
  parentId: string | null;
  parentName?: string | null;
  existingCodes: string[];       // active office codes, for uniqueness check (uppercase-compare)
  pending?: boolean;             // true while the create mutation runs (orchestrator passes this)
  onHide: () => void;
  onAdd: (data: { code: string; name: string | null; typeId: OfficeType | null; parentId: string | null }) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function QuickAddDialog({
  visible,
  parentId,
  parentName,
  existingCodes,
  pending = false,
  onHide,
  onAdd,
}: QuickAddDialogProps) {
  const t = useTranslations('dashboardPages.offices');

  const [code,   setCode]   = useState('');
  const [name,   setName]   = useState('');
  const [typeId, setTypeId] = useState<OfficeType | null>(null);
  const [err,    setErr]    = useState('');

  // Reset fields whenever the dialog opens
  useEffect(() => {
    if (visible) {
      setCode('');
      setName('');
      setTypeId(null);
      setErr('');
    }
  }, [visible]);

  function handleSubmit() {
    const trimmed = code.trim();
    if (!trimmed) {
      setErr(t('quickAddDialog.errRequired'));
      return;
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
      setErr(t('quickAddDialog.errFormat'));
      return;
    }
    const upper = trimmed.toUpperCase();
    if (existingCodes.some((c) => c.toUpperCase() === upper)) {
      setErr(t('quickAddDialog.errTaken'));
      return;
    }
    onAdd({
      code: trimmed,
      name: name.trim() || null,
      typeId: typeId ?? null,
      parentId,
    });
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') handleSubmit();
    if (e.key === 'Escape') onHide();
  }

  // ── Header ────────────────────────────────────────────────────────────────

  const header = parentName
    ? t('quickAddDialog.titleUnder', { parentName })
    : t('quickAddDialog.title');

  // ── Footer ────────────────────────────────────────────────────────────────

  const footer = (
    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
      <Button
        label={t('actions.cancel')}
        text
        onClick={onHide}
        disabled={pending}
      />
      <Button
        label={pending ? t('quickAddDialog.adding') : t('quickAddDialog.add')}
        icon="pi pi-plus"
        loading={pending}
        disabled={pending}
        onClick={handleSubmit}
      />
    </div>
  );

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={header}
      style={{ width: 400 }}
      draggable={false}
      resizable={false}
      modal
      footer={footer}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

        {/* ── Code ──────────────────────────────────────────────────────── */}
        <div>
          <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>
            {t('quickAddDialog.codeLabel')}{' '}
            <span style={{ color: '#ef4444' }}>*</span>
          </label>
          <InputText
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setErr('');
            }}
            placeholder={t('quickAddDialog.codePlaceholder')}
            className={err ? 'p-invalid' : ''}
            style={{ width: '100%', fontFamily: 'monospace' }}
            autoFocus
            onKeyDown={handleKeyDown}
          />
          {err && (
            <small className="p-error" style={{ display: 'block', marginTop: 4 }}>
              {err}
            </small>
          )}
        </div>

        {/* ── Name ──────────────────────────────────────────────────────── */}
        <div>
          <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>
            {t('quickAddDialog.nameLabel')}
          </label>
          <InputText
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('quickAddDialog.namePlaceholder')}
            style={{ width: '100%' }}
            onKeyDown={handleKeyDown}
          />
        </div>

        {/* ── Type ──────────────────────────────────────────────────────── */}
        <div>
          <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>
            {t('quickAddDialog.typeLabel')}
          </label>
          <Dropdown
            value={typeId}
            options={OFFICE_TYPE_OPTIONS}
            optionLabel="label"
            optionValue="value"
            onChange={(e) => setTypeId(e.value as OfficeType | null)}
            placeholder={t('quickAddDialog.typePlaceholder')}
            style={{ width: '100%' }}
          />
        </div>

      </div>
    </Dialog>
  );
}
