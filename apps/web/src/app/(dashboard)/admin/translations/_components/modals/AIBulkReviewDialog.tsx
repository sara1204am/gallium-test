'use client';

/**
 * Bulk review dialog for AI batch generation results (FR-UX-11).
 * Opens when an AI_JOB_DONE notification arrives. Lets the user:
 *   - inspect generated translations + confidence
 *   - select all / select high-confidence only / deselect all
 *   - apply selection (writes DRAFTs with AI metadata + history rows)
 *
 * Low-confidence rows (< 0.85) are pre-deselected to enforce review.
 */
import { useEffect, useMemo, useState } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Checkbox } from 'primereact/checkbox';
import {
  aiApplyBulkReview,
  aiGetBulkReview,
  type AIBulkReviewBatch,
  type AIBulkReviewItem,
} from '@/lib/api/translations';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { AIBadge, Btn } from '../ui';

export interface AIBulkReviewDialogProps {
  batchId: string | null;
  onClose: () => void;
  onApplied: () => void;
}

export function AIBulkReviewDialog({ batchId, onClose, onApplied }: AIBulkReviewDialogProps) {
  const toastRef = useTranslationsToast();
  const [batch, setBatch] = useState<AIBulkReviewBatch | null>(null);
  const [selected, setSelected] = useState<AIBulkReviewItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!batchId) {
      setBatch(null);
      setSelected([]);
      return;
    }
    setLoading(true);
    aiGetBulkReview(batchId)
      .then((res) => {
        setBatch(res);
        // Pre-select high-confidence rows.
        setSelected(res.items.filter((i) => i.confidence >= 0.85));
      })
      .catch((e) => {
        toastRef.current?.show({
          severity: 'error',
          summary: 'Load failed',
          detail: e instanceof Error ? e.message : 'Unknown',
          life: 4000,
        });
      })
      .finally(() => setLoading(false));
  }, [batchId, toastRef]);

  const handleSelectAll = () => {
    if (!batch) return;
    setSelected(batch.items.slice());
  };
  const handleSelectHigh = () => {
    if (!batch) return;
    setSelected(batch.items.filter((i) => i.confidence >= 0.85));
  };
  const handleDeselectAll = () => setSelected([]);

  const handleApply = async () => {
    if (!batchId || selected.length === 0) return;
    setApplying(true);
    try {
      const res = await aiApplyBulkReview(
        batchId,
        selected.map((s) => s.id),
      );
      toastRef.current?.show({
        severity: 'success',
        summary: 'Applied',
        detail: `${res.applied} translation${res.applied === 1 ? '' : 's'} saved as draft.`,
        life: 3500,
      });
      onApplied();
      onClose();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Apply failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setApplying(false);
    }
  };

  const confidenceTag = useMemo(
    () => (item: AIBulkReviewItem) => {
      let label = 'Low';
      let bg = 'var(--tm-danger-light)';
      let fg = 'var(--tm-danger)';
      if (item.confidence >= 0.85) {
        label = 'High';
        bg = 'var(--tm-success-light)';
        fg = 'var(--tm-success)';
      } else if (item.confidence >= 0.6) {
        label = 'Review';
        bg = 'var(--tm-warning-light)';
        fg = 'var(--tm-warning)';
      }
      return (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 11,
            fontWeight: 700,
            color: fg,
            background: bg,
            padding: '2px 7px',
            borderRadius: 99,
          }}
        >
          {label} · {Math.round(item.confidence * 100)}%
        </span>
      );
    },
    [],
  );

  return (
    <AppDialog
      header="AI generation review"
      visible={Boolean(batchId)}
      onHide={onClose}
      className="tm-root"
      style={{ width: 1000, maxWidth: '95vw' }}
      modal
      dismissableMask
    >
      {loading && <div style={{ padding: 24, color: 'var(--tm-text-3)' }}>Loading…</div>}
      {!loading && batch && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
          <div
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'center',
              padding: '12px 14px',
              background: 'var(--tm-ai-tint)',
              borderRadius: 11,
            }}
          >
            <AIBadge />
            <span style={{ fontSize: 13, color: 'var(--tm-text-2)' }}>
              {batch.items.length} translations generated · {selected.length} selected
            </span>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              <Btn variant="ghost" size="sm" onClick={handleSelectAll}>
                Select all
              </Btn>
              <Btn variant="ghost" size="sm" onClick={handleSelectHigh}>
                Select high-confidence
              </Btn>
              <Btn variant="ghost" size="sm" onClick={handleDeselectAll}>
                Deselect all
              </Btn>
            </div>
          </div>
          <DataTable
            value={batch.items}
            selection={selected}
            onSelectionChange={(e) => setSelected(e.value as AIBulkReviewItem[])}
            selectionMode="checkbox"
            dataKey="id"
            scrollable
            scrollHeight="50vh"
            stripedRows
            emptyMessage="No items in this batch."
          >
            <Column
              selectionMode="multiple"
              headerStyle={{ width: 36 }}
              body={(row: AIBulkReviewItem) => (
                <Checkbox
                  checked={selected.some((s) => s.id === row.id)}
                  onChange={(e) => {
                    if (e.checked) setSelected((s) => [...s, row]);
                    else setSelected((s) => s.filter((x) => x.id !== row.id));
                  }}
                />
              )}
            />
            <Column
              header="Key"
              field="keyPath"
              body={(row: AIBulkReviewItem) => (
                <code
                  style={{ fontFamily: 'var(--tm-mono)', fontSize: 11, color: 'var(--tm-text-2)' }}
                >
                  {row.keyPath}
                </code>
              )}
              style={{ minWidth: 200 }}
            />
            <Column header="Lang" field="lang" style={{ width: 90 }} />
            <Column
              header="Generated value"
              field="value"
              body={(row: AIBulkReviewItem) => (
                <span style={{ fontSize: 13, color: 'var(--tm-text)' }}>{row.value}</span>
              )}
              style={{ minWidth: 320 }}
            />
            <Column
              header="Confidence"
              body={(row: AIBulkReviewItem) => confidenceTag(row)}
              style={{ width: 130 }}
            />
          </DataTable>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              paddingTop: 14,
              borderTop: '1px solid var(--tm-border)',
            }}
          >
            <span style={{ fontSize: 12.5, color: 'var(--tm-text-3)' }}>
              {selected.length} of {batch.items.length} selected
            </span>
            <div style={{ flex: 1 }} />
            <Btn variant="ghost" onClick={onClose}>
              Cancel
            </Btn>
            <Btn
              variant="ai"
              icon="check"
              loading={applying}
              disabled={selected.length === 0}
              onClick={() => void handleApply()}
            >
              Apply {selected.length} translation{selected.length === 1 ? '' : 's'}
            </Btn>
          </div>
        </div>
      )}
    </AppDialog>
  );
}
