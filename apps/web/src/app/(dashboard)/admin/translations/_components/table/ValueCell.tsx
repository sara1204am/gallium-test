import { useTranslations } from 'next-intl';
import { AIBadge, Icon } from '../ui';
import type { ApiKeyValue } from '@/lib/api/translations';

export interface ValueCellProps {
  val: ApiKeyValue | undefined;
}

export function ValueCell({ val }: ValueCellProps) {
  const t = useTranslations('translationManager.table');
  const isEmpty = !val?.value;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
      {isEmpty ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Icon name="alertTriangle" size={12} color="#f59e0b" />
          <span style={{ fontSize: 11, color: '#9ca3af', fontStyle: 'italic' }}>{t('emptyValue')}</span>
        </div>
      ) : (
        <span
          style={{
            fontSize: 12,
            color: 'var(--tm-text-2)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            maxWidth: 200,
            display: 'block',
          }}
          title={val.value}
        >
          {val.value}
        </span>
      )}
      {!isEmpty && val?.isAiGenerated && <AIBadge />}
    </div>
  );
}
