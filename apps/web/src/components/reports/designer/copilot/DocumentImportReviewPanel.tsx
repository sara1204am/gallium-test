'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { RecognizedBlockType, RecognizedSpec } from '@ga10/shared';
import type { ApplyMode } from './useDocumentImport';

const BLOCK_TYPES: RecognizedBlockType[] = ['text', 'table', 'image', 'qr', 'signature', 'chart', 'barcode', 'shape'];

interface Props {
  spec: RecognizedSpec;
  busy: boolean;
  onDeleteBlock: (id: string) => void;
  onSetBlockType: (id: string, type: RecognizedBlockType) => void;
  onGenerate: (mode: ApplyMode) => void;
  onCancel: () => void;
}

export function DocumentImportReviewPanel({ spec, busy, onDeleteBlock, onSetBlockType, onGenerate, onCancel }: Props) {
  const t = useTranslations('reports.docImport');
  const [mode, setMode] = useState<ApplyMode>('replace');
  const blocks = spec.pages.flatMap((p) => p.blocks);

  return (
    <div style={{ padding: 12, borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>{t('reviewTitle')}</strong>
        <Button text size="small" icon="pi pi-times" aria-label={t('cancel')} onClick={onCancel} disabled={busy} />
      </div>

      {blocks.length === 0 ? (
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('empty')}</p>
      ) : (
        <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
          <tbody>
            {blocks.map((b) => (
              <tr key={b.id} role="row" style={{ borderTop: '1px solid var(--color-border)' }}>
                <td style={{ padding: '4px 6px' }}>
                  <select
                    aria-label={t('blockType')}
                    value={b.type}
                    disabled={busy}
                    onChange={(e) => onSetBlockType(b.id, e.target.value as RecognizedBlockType)}
                  >
                    {BLOCK_TYPES.map((tp) => (
                      <option key={tp} value={tp}>{tp}</option>
                    ))}
                  </select>
                </td>
                <td style={{ padding: '4px 6px', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {b.text ?? ''}
                </td>
                <td style={{ padding: '4px 6px', color: b.confidence < 0.5 ? 'var(--color-danger, #ef4444)' : 'var(--color-text-secondary)' }}>
                  {Math.round(b.confidence * 100)}%
                </td>
                <td style={{ padding: '4px 6px' }}>
                  <Button text size="small" icon="pi pi-trash" aria-label={t('delete')} disabled={busy} onClick={() => onDeleteBlock(b.id)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
        <Button
          size="small"
          outlined={mode !== 'replace'}
          label={t('modeReplace')}
          disabled={busy}
          onClick={() => setMode('replace')}
        />
        <Button
          size="small"
          outlined={mode !== 'create'}
          label={t('modeCreate')}
          disabled={busy}
          onClick={() => setMode('create')}
        />
        <span style={{ flex: 1 }} />
        <Button
          size="small"
          icon={busy ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
          label={t('generate')}
          disabled={busy || blocks.length === 0}
          onClick={() => onGenerate(mode)}
        />
      </div>
    </div>
  );
}
