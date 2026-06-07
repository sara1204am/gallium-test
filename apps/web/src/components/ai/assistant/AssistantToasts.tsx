'use client';

import { useTranslations } from 'next-intl';
import type { ToastItem } from './types';

export function AssistantToasts({
  items,
  onDismiss,
}: {
  items: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  const t = useTranslations('aiAssistant');
  return (
    <div className="ai-toasts">
      {items.map((item) => (
        <div key={item.id} className={`ai-toast is-${item.kind}`} role="status">
          <i
            className={`pi ${
              item.kind === 'success'
                ? 'pi-check-circle'
                : item.kind === 'error'
                  ? 'pi-times-circle'
                  : 'pi-info-circle'
            }`}
            aria-hidden="true"
          />
          <span>{item.text}</span>
          <button type="button" aria-label={t('header.close')} onClick={() => onDismiss(item.id)}>
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
