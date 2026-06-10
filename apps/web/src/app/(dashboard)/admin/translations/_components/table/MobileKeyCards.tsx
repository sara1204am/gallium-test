'use client';

import { useTranslations } from 'next-intl';
import type { ApiKey } from '@/lib/api/translations';
import { AIBadge, Btn, Icon, KeyPathDisplay, StatusTag } from '../ui';
import type { StatusTagValue } from '../ui';

export interface MobileKeyCardsProps {
  rows: ApiKey[];
  languages: Array<{ code: string; name: string; flag: string | null }>;
  onEdit: (id: string) => void;
  onHistory: (id: string) => void;
  onDelete: (key: ApiKey) => void;
  /** Optional empty-state message shown when there are no rows. */
  emptyMessage?: string;
  loading?: boolean;
}

/**
 * Compact per-key card list shown at ≤767px instead of the wide DataTable.
 * Mirrors `tm-screen1.jsx`'s `MobileKeyCards`: keyPath + status, per-language
 * present/missing indicators, an AI badge when any value is AI-generated, and
 * the edit / history / delete actions preserved from the desktop table.
 */
export function MobileKeyCards({
  rows,
  languages,
  onEdit,
  onHistory,
  onDelete,
  emptyMessage,
  loading = false,
}: MobileKeyCardsProps) {
  const t = useTranslations('translationManager.table');
  const tAria = useTranslations('translationManager.shell.aria');

  if (loading && rows.length === 0) {
    return (
      <div className="tm-card-list" role="status" aria-live="polite">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            // Static skeleton list — index keys are safe here.
            // eslint-disable-next-line react/no-array-index-key
            key={i}
            className="tm-card tm-shimmer"
            style={{ height: 92 }}
            aria-hidden="true"
          />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div
        className="tm-card-list"
        style={{
          alignItems: 'center',
          color: 'var(--tm-text-3)',
          fontSize: 13,
          padding: '40px 16px',
        }}
      >
        {emptyMessage ?? t('emptyMessage')}
      </div>
    );
  }

  return (
    <div className="tm-card-list">
      {rows.map((key) => {
        const anyAi = Object.values(key.values).some((v) => v?.isAiGenerated);
        return (
          <div key={key.id} className="tm-card">
            <div className="tm-card-row" style={{ alignItems: 'flex-start' }}>
              <button
                type="button"
                onClick={() => onEdit(key.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  minWidth: 0,
                  border: 'none',
                  background: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <KeyPathDisplay keyPath={key.keyPath} size="md" />
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                {key.isShared && <StatusTag status="Shared" small />}
                <StatusTag status={key.status as StatusTagValue} small />
              </div>
            </div>

            <div
              className="tm-card-row"
              style={{ justifyContent: 'flex-start', gap: 10, flexWrap: 'wrap', fontSize: 11 }}
            >
              {languages.map((lang) => {
                const hasVal = Boolean(key.values[lang.code]?.value);
                return (
                  <span
                    key={lang.code}
                    title={`${lang.name}: ${hasVal ? t('present') : t('emptyValue')}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 3,
                      color: hasVal ? 'var(--tm-text-3)' : 'var(--tm-warning)',
                    }}
                  >
                    <span aria-hidden="true">{lang.flag ?? lang.code}</span>
                    <Icon
                      name={hasVal ? 'check' : 'alertTriangle'}
                      size={11}
                      color={hasVal ? 'var(--tm-success)' : 'var(--tm-warning)'}
                    />
                  </span>
                );
              })}
              {anyAi && <AIBadge />}
            </div>

            <div className="tm-card-row" style={{ justifyContent: 'flex-end', gap: 4 }}>
              <Btn variant="outline" size="sm" icon="pencil" onClick={() => onEdit(key.id)}>
                {t('actionEdit')}
              </Btn>
              <Btn
                variant="ghost"
                size="sm"
                icon="clock"
                aria-label={tAria('history')}
                title={t('actionHistory')}
                onClick={() => onHistory(key.id)}
              />
              <Btn
                variant="danger"
                size="sm"
                icon="trash"
                aria-label={tAria('delete')}
                title={t('actionDelete')}
                onClick={() => onDelete(key)}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
