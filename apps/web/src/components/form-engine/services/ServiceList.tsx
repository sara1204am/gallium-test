'use client';

import { useTranslations } from 'next-intl';
import type { FormEngineService } from '@ga10/shared';

interface Props {
  services: FormEngineService[];
  selectedId: string | null;
  onSelect: (svc: FormEngineService) => void;
  onCreateService: () => void;
}

export function ServiceList({ services, selectedId, onSelect, onCreateService }: Props) {
  const t = useTranslations('formEngine.services');

  return (
    <div className="flex flex-col h-full border-e border-[var(--color-border)] bg-[var(--color-surface)]">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--color-border)]">
        <span className="text-sm font-semibold">{t('services')}</span>
        <button
          type="button"
          onClick={onCreateService}
          className="ms-auto flex items-center gap-1 rounded px-3 py-1.5 text-xs font-medium bg-[var(--color-primary)] text-[var(--color-primary-fg)]"
        >
          <span className="pi pi-plus text-[11px]" />
          {t('newService')}
        </button>
      </div>

      {/* Service list */}
      <ul
        className="flex-1 overflow-y-auto divide-y divide-[var(--color-border)]"
        role="listbox"
        aria-label={t('serviceList')}
      >
        {services.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-[var(--color-muted)]">
            {t('noServices')}
          </li>
        )}
        {services.map((svc) => {
          const isSelected = svc.id === selectedId;
          return (
            <li
              key={svc.id}
              role="option"
              aria-selected={isSelected}
              tabIndex={0}
              onClick={() => onSelect(svc)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(svc);
                }
              }}
              className={`px-3 py-3 cursor-pointer transition-colors hover:bg-[var(--color-hover)] ${
                isSelected ? 'bg-[var(--color-selected,oklch(0.95_0.01_250))]' : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {/* Color dot */}
                {svc.color && (
                  <span
                    className="shrink-0 w-2.5 h-2.5 rounded-full"
                    style={{ background: svc.color }}
                  />
                )}
                {/* Icon */}
                {svc.icon && (
                  <span className="material-symbols-outlined text-base shrink-0" aria-hidden>
                    {svc.icon}
                  </span>
                )}
                <span className="flex-1 truncate text-sm font-medium">{svc.name}</span>
              </div>
              {svc.description && (
                <p className="mt-0.5 truncate text-xs text-[var(--color-muted)] ps-4">
                  {svc.description}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
