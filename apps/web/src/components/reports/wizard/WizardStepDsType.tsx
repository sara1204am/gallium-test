'use client';
// [WIZ-EPIC]
import React from 'react';
import { useTranslations } from 'next-intl';
import { Tooltip } from 'primereact/tooltip';
import type { DsType } from './wizard.types';

interface DsOption {
  type: DsType;
  icon: string;
  labelKey: string;
  descKey: string;
  tooltipKey: string;
  color: string;
  bgColor: string;
}

const DS_OPTIONS: DsOption[] = [
  {
    type: 'static',
    icon: 'pi pi-database',
    labelKey: 'dsTypes.static',
    descKey: 'dsTypes.staticDesc',
    tooltipKey: 'dsTypes.staticTooltip',
    color: '#7c3aed',
    bgColor: '#f5f3ff',
  },
  {
    type: 'internal',
    icon: 'pi pi-server',
    labelKey: 'dsTypes.internal',
    descKey: 'dsTypes.internalDesc',
    tooltipKey: 'dsTypes.internalTooltip',
    color: '#0891b2',
    bgColor: '#ecfeff',
  },
  {
    type: 'prisma-query',
    icon: 'pi pi-table',
    labelKey: 'dsTypes.prisma',
    descKey: 'dsTypes.prismaDesc',
    tooltipKey: 'dsTypes.prismaTooltip',
    color: '#0d9488',
    bgColor: '#f0fdfa',
  },
  {
    type: 'rest-api',
    icon: 'pi pi-globe',
    labelKey: 'dsTypes.rest',
    descKey: 'dsTypes.restDesc',
    tooltipKey: 'dsTypes.restTooltip',
    color: '#d97706',
    bgColor: '#fffbeb',
  },
];

interface Props {
  selected: DsType | undefined;
  onChange: (type: DsType) => void;
}

export function WizardStepDsType({ selected, onChange }: Props) {
  const t = useTranslations('reports.wizard');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('steps.dsType')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">{t('dsTypeSubtitle')}</p>
      </div>

      <Tooltip target="[data-wiz-ds-tooltip]" style={{ maxWidth: 280, fontSize: 12 }} />

      <div className="grid grid-cols-2 gap-3">
        {DS_OPTIONS.map((opt) => {
          const isSelected = selected === opt.type;
          return (
            <button
              key={opt.type}
              type="button"
              data-wiz-ds-tooltip={t(opt.tooltipKey as Parameters<typeof t>[0])}
              onClick={() => onChange(opt.type)}
              style={{
                background: isSelected ? opt.bgColor : '#fff',
                borderColor: isSelected ? opt.color : '#e5e7eb',
                borderWidth: isSelected ? 2 : 1,
                borderStyle: 'solid',
                borderRadius: 12,
                padding: '16px',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease',
                position: 'relative',
                outline: 'none',
              }}
            >
              {/* Selected check */}
              {isSelected && (
                <span
                  style={{
                    position: 'absolute',
                    top: 10,
                    right: 10,
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: '#22c55e',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <i className="pi pi-check" style={{ fontSize: 10, color: '#fff' }} />
                </span>
              )}

              {/* Icon */}
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  background: opt.bgColor,
                  border: `1px solid ${opt.color}30`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 12,
                }}
              >
                <i className={opt.icon} style={{ fontSize: 20, color: opt.color }} />
              </div>

              {/* Label */}
              <div style={{ fontWeight: 600, fontSize: 14, color: isSelected ? opt.color : '#111827', marginBottom: 4 }}>
                {t(opt.labelKey as Parameters<typeof t>[0])}
              </div>

              {/* Desc */}
              <div style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.4 }}>
                {t(opt.descKey as Parameters<typeof t>[0])}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
