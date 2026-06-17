'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { RecognizedBlockType, RecognizedSpec, RecognizedBbox } from '@ga10/shared';
import type { ApplyMode } from './useDocumentImport';
import { DocumentPreviewOverlay } from './DocumentPreviewOverlay';

const BLOCK_TYPES: RecognizedBlockType[] = ['text', 'table', 'image', 'qr', 'signature', 'chart', 'barcode', 'shape'];

const REFINE_PRESETS: Array<{ key: string; instruction: string }> = [
  { key: 'Modernize', instruction: 'Modernize the design: clean spacing, a refined palette, and a modern sans-serif font.' },
  { key: 'OptimizeSpace', instruction: 'Optimize the use of space: reduce gaps, align blocks, and balance the layout.' },
  { key: 'Reorganize', instruction: 'Reorganize the layout into a clear top-to-bottom reading order with logical grouping.' },
  { key: 'Readability', instruction: 'Improve readability: larger headings, consistent alignment, and a clearer visual hierarchy.' },
  { key: 'Corporate', instruction: 'Apply a clean, professional corporate style: a restrained palette, consistent typography, and aligned blocks.' },
];

interface Props {
  spec: RecognizedSpec;
  busy: boolean;
  onDeleteBlock: (id: string) => void;
  onSetBlockType: (id: string, type: RecognizedBlockType) => void;
  onGenerate: (mode: ApplyMode) => void;
  onCancel: () => void;
  onRefine?: (instruction: string) => void;
  refining?: boolean;
  previewImage?: string | null;
  previewMimeType?: string;
  onSetBlockBbox?: (id: string, bbox: RecognizedBbox) => void;
  onSetBlockBinding?: (id: string, binding: string) => void;
}

export function DocumentImportReviewPanel({ spec, busy, onDeleteBlock, onSetBlockType, onGenerate, onCancel, onRefine, refining, previewImage, previewMimeType, onSetBlockBbox, onSetBlockBinding }: Props) {
  const t = useTranslations('reports.docImport');
  const [mode, setMode] = useState<ApplyMode>('replace');
  const [refineText, setRefineText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const blocks = spec.pages.flatMap((p) => p.blocks);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(70vh, 560px)', borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderBottom: '1px solid var(--color-border)', flexShrink: 0 }}>
        <strong style={{ fontSize: 13 }}>{t('reviewTitle')}</strong>
        <Button text size="small" icon="pi pi-times" aria-label={t('cancel')} onClick={onCancel} disabled={busy} />
      </div>

      {/* Scrollable content: preview + block list + refine. Bounded so the action
          footer below stays visible no matter how many blocks were detected. */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 12 }}>
      {previewImage && onSetBlockBbox && (
        <div style={{ marginBottom: 10, maxHeight: 280, overflow: 'auto', border: '1px solid var(--color-border)', borderRadius: 6 }}>
          <DocumentPreviewOverlay
            previewImage={previewImage}
            previewMimeType={previewMimeType}
            blocks={blocks}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onSetBbox={onSetBlockBbox}
          />
        </div>
      )}

      {blocks.length === 0 ? (
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('empty')}</p>
      ) : (
        <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
          <tbody>
            {blocks.map((b) => (
              <tr key={b.id} style={{ borderTop: '1px solid var(--color-border)', background: b.id === selectedId ? 'rgba(59,130,246,0.08)' : undefined }} onClick={() => setSelectedId(b.id)}>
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
                {onSetBlockBinding && (
                  <td style={{ padding: '4px 6px' }}>
                    <input
                      aria-label={t('blockBinding')}
                      defaultValue={b.binding ?? ''}
                      placeholder={t('blockBindingPlaceholder')}
                      disabled={busy}
                      onChange={(e) => onSetBlockBinding(b.id, e.target.value)}
                      style={{ width: 120, fontSize: 11, height: 24, padding: '0 6px', border: '1px solid var(--color-border)', borderRadius: 4 }}
                    />
                  </td>
                )}
                <td style={{ padding: '4px 6px' }}>
                  <Button text size="small" icon="pi pi-trash" aria-label={t('delete')} disabled={busy} onClick={() => onDeleteBlock(b.id)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {onRefine && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
          <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('refineTitle')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
            {REFINE_PRESETS.map((p) => (
              <Button key={p.key} size="small" outlined disabled={busy || refining} label={t(`refinePreset${p.key}` as Parameters<typeof t>[0])} onClick={() => onRefine(p.instruction)} />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              value={refineText}
              onChange={(e) => setRefineText(e.target.value)}
              placeholder={t('refinePlaceholder')}
              disabled={busy || refining}
              style={{ flex: 1, height: 28, fontSize: 12, padding: '0 8px', border: '1px solid var(--color-border)', borderRadius: 6, background: 'var(--color-bg)' }}
            />
            <Button
              size="small"
              icon={refining ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
              label={t('refineRun')}
              disabled={busy || refining || !refineText.trim()}
              onClick={() => { onRefine(refineText.trim()); setRefineText(''); }}
            />
          </div>
        </div>
      )}

      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '10px 12px', borderTop: '1px solid var(--color-border)', flexShrink: 0, flexWrap: 'wrap' }}>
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
