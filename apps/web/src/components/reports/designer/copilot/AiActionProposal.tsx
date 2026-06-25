'use client';
import React from 'react';
import { Button } from 'primereact/button';
import { useTranslations } from 'next-intl';
import type { AiChange, AiImpact } from '@/lib/reports/ai-impact';

export interface ProposalData {
  changes: AiChange[];
  impact: AiImpact;
  skipped: Array<{ op: string; id?: string; reason: string }>;
}

interface Props extends ProposalData {
  onApply: () => void;
  onCancel: () => void;
}

// element type → i18n key under reports.copilot.proposal (hyphenated types need the
// explicit mapping — `el_${type}` would yield `el_page-number`, which doesn't exist).
export const EL_KEY: Record<string, string> = {
  text: 'el_text', number: 'el_number', table: 'el_table', chart: 'el_chart',
  qr: 'el_qr', barcode: 'el_barcode', image: 'el_image', signature: 'el_signature',
  'signature-field': 'el_signature', 'page-number': 'el_pageNumber', shape: 'el_shape',
  conditional: 'el_group',
};

const SKIP_KEY: Record<string, string> = {
  element_not_found: 'skipElementNotFound',
  invalid_op: 'skipInvalidOp',
  out_of_scope: 'skipOutOfScope',
};

const LEVEL_COLOR: Record<AiImpact['level'], string> = {
  local: 'var(--color-success, #16a34a)',
  partial: 'var(--color-primary, #2563eb)',
  medium: 'var(--color-warning, #f59e0b)',
  global: 'var(--color-danger, #dc2626)',
};

export function AiActionProposal({ changes, impact, skipped, onApply, onCancel }: Props) {
  const t = useTranslations('reports.copilot.proposal');
  const elLabel = (type?: string) => (type && EL_KEY[type] ? t(EL_KEY[type]) : (type ?? t('el_element')));

  function changeLine(c: AiChange): string {
    switch (c.kind) {
      case 'add':
        return t('changeAdd', { type: elLabel(c.elementType) });
      case 'remove':
        return t('changeRemove', { type: elLabel(c.elementType) });
      case 'theme':
        return t('changeTheme');
      case 'edit': {
        const aspects = (c.aspects ?? []).map((a) => t(`aspect_${a}`)).join(', ');
        return aspects
          ? t('changeEditAspects', { type: elLabel(c.elementType), aspects })
          : t('changeEdit', { type: elLabel(c.elementType) });
      }
      default:
        return '';
    }
  }

  const hasChanges = changes.length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(70vh, 520px)' }}>
      {/* Header (fixed) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 18px', borderBottom: '1px solid var(--color-border)', flexShrink: 0 }}>
        <i className="pi pi-sparkles" style={{ color: 'var(--color-primary, #2563eb)' }} />
        <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--color-fg)' }}>{t('title')}</span>
        <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, color: '#fff', background: LEVEL_COLOR[impact.level] }}>
          {t(`level_${impact.level}`)}
        </span>
      </div>

      {/* Scrollable body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* What it will do */}
        {hasChanges ? (
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('willDo')}</div>
            <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {changes.map((c, i) => (
                <li key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 13, color: 'var(--color-fg)' }}>
                  <i className={`pi ${c.kind === 'remove' ? 'pi-minus-circle' : c.kind === 'add' ? 'pi-plus-circle' : 'pi-pencil'}`} style={{ fontSize: 11, color: 'var(--color-primary, #2563eb)', marginTop: 3 }} />
                  <span>{changeLine(c)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('nothingToApply')}</div>
        )}

        {/* Impact counts */}
        {hasChanges && (
          <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>
            {t('impactCounts', { modified: impact.modified, added: impact.added, removed: impact.removed })}
          </div>
        )}

        {/* Why something couldn't be done */}
        {skipped.length > 0 && (
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('couldNot')}</div>
            <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {skipped.map((s, i) => (
                <li key={i} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 12, color: 'var(--color-muted)' }}>
                  <i className="pi pi-exclamation-circle" style={{ fontSize: 11, color: 'var(--color-warning, #f59e0b)', marginTop: 3 }} />
                  <span>{t(SKIP_KEY[s.reason] ?? 'skipGeneric')}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Actions (fixed footer — always visible) */}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '12px 18px', borderTop: '1px solid var(--color-border)', flexShrink: 0 }}>
        <Button label={t('cancel')} size="small" text severity="secondary" onClick={onCancel} />
        {hasChanges && <Button label={t('apply')} icon="pi pi-check" size="small" onClick={onApply} />}
      </div>
    </div>
  );
}
