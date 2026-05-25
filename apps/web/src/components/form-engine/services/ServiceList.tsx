'use client';

// Form Engine — Service list (spec §8, left column).
//
// Lives inside MasterDetail's `list` slot. A header ("Services" + count) with a
// "+ New service" button, then the service rows. Each row shows the service's
// branding dot (its tab color), name, an optional short tab-label chip, and a
// "Default" pill for the default service. Empty state: "No services yet."
//
// Pure presentation over data the parent owns — it only emits select / new
// intents.

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { FormEngineService } from '@ga10/shared';
import { DEFAULT_COLOR } from './ServiceDialog';

export interface ServiceListProps {
  services: FormEngineService[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNewService: () => void;
}

export function ServiceList({
  services,
  selectedId,
  onSelect,
  onNewService,
}: ServiceListProps) {
  const t = useTranslations('formEngine.services');

  return (
    <div className="fe-svc-list">
      <div className="fe-svc-list-controls">
        <div className="fe-svc-list-head">
          <span className="fe-svc-list-title">{t('listTitle')}</span>
          <span className="fe-svc-count">
            {t('serviceCount', { count: services.length })}
          </span>
        </div>
        <Button
          className="fe-svc-new-btn"
          icon="pi pi-plus"
          label={t('newService')}
          onClick={onNewService}
        />
      </div>

      {services.length === 0 ? (
        <p className="fe-svc-list-empty">{t('listEmpty')}</p>
      ) : (
        <div className="fe-svc-rows">
          {services.map((service) => {
            const active = service.id === selectedId;
            return (
              <button
                key={service.id}
                type="button"
                className={`fe-svc-row${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => onSelect(service.id)}
              >
                <span
                  className="fe-svc-row-dot"
                  aria-hidden
                  style={{ background: service.color ?? DEFAULT_COLOR }}
                />
                <span className="fe-svc-row-name" title={service.name}>
                  {service.name}
                </span>
                {service.tabLabel && (
                  <span className="fe-svc-row-tablabel">{service.tabLabel}</span>
                )}
                {service.isDefault && (
                  <span className="fe-svc-row-default">{t('defaultBadge')}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
