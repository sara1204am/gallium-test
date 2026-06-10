import { useTranslations } from 'next-intl';
import { AIBadge, Icon, StatusTag } from '../ui';
import type { ApiKeyValue } from '@/lib/api/translations';

export interface ValueCellProps {
  val: ApiKeyValue | undefined;
}

/**
 * Per-language value cell, matching the prototype `ValueCell` (root.jsx
 * lines 124–140): empty → italic "empty" with a leading warning icon; else
 * the value (truncated to one line) followed by a badge row (Draft StatusTag,
 * AIBadge, needs-review). All colours come from `--tm-*` tokens.
 */
export function ValueCell({ val }: ValueCellProps) {
  const t = useTranslations('translationManager.table');
  const isEmpty = !val?.value;

  if (isEmpty) {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          fontSize: 12.5,
          color: 'var(--tm-text-3)',
          fontStyle: 'italic',
        }}
      >
        <Icon name="alertTriangle" size={12} color="var(--tm-warning)" />
        {t('emptyValue')}
      </span>
    );
  }

  const isDraft = val.status === 'DRAFT';
  const needsReview = val.needsReview;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <span
        style={{
          fontSize: 'var(--tm-cell-fs, 13px)',
          color: 'var(--tm-text)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          maxWidth: 200,
        }}
        title={val.value}
      >
        {val.value}
      </span>
      {(isDraft || val.isAiGenerated || needsReview) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isDraft && <StatusTag status="Draft" small />}
          {val.isAiGenerated && <AIBadge size="sm" confidence={val.aiConfidence ?? undefined} />}
          {needsReview && (
            <span
              title={t('needsReview')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '1px 6px',
                borderRadius: 99,
                fontSize: 10.5,
                fontWeight: 600,
                color: 'var(--tm-warning)',
                background: 'var(--tm-warning-light)',
              }}
            >
              <Icon name="alertTriangle" size={10} color="var(--tm-warning)" />
              {t('needsReviewShort')}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
