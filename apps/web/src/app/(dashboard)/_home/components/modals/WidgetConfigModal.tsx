'use client';

// Dashboard Builder — widget configuration (split live-preview + form with
// progressive disclosure). Faithful port of the prototype `WidgetConfigModal`.
//
// The live preview is supplied by the orchestrator to avoid a hard dependency
// on the in-flight widget renderer files: pass either a ready `previewSlot`
// node, or a `renderPreview(widget)` callback that the modal re-invokes with
// the live (unsaved) widget draft so the preview updates as the form changes.

import { type ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { InputSwitch } from 'primereact/inputswitch';
import { InputText } from 'primereact/inputtext';
import { SelectButton } from 'primereact/selectbutton';
import { CATALOG_BY_TYPE, type WidgetInstance, type WidgetSize } from '@ga10/shared';
import { Modal } from '../Modal';
import { ModalHead } from '../ModalHead';

export interface WidgetConfigModalProps {
  visible: boolean;
  onHide: () => void;
  /** The widget instance being configured (prefills the form). */
  widget: WidgetInstance;
  /**
   * Render the live preview for the live (unsaved) widget draft. Re-invoked on
   * every form change. Supply this OR `previewSlot`.
   */
  renderPreview?: (widget: WidgetInstance) => ReactNode;
  /** Static preview node — used when `renderPreview` is not provided. */
  previewSlot?: ReactNode;
  onSave: (updated: WidgetInstance) => void;
}

const SIZE_OPTIONS: WidgetSize[] = ['S', 'M', 'L', 'FULL'];

export function WidgetConfigModal({
  visible,
  onHide,
  widget,
  renderPreview,
  previewSlot,
  onSave,
}: WidgetConfigModalProps) {
  const t = useTranslations('dashboardPages.builder');
  const meta = CATALOG_BY_TYPE[widget.type];

  const [cfg, setCfg] = useState<Record<string, unknown>>({ ...widget.config });
  const [size, setSize] = useState<WidgetSize>(widget.size);
  const [title, setTitle] = useState(widget.title ?? '');
  const [more, setMore] = useState(false);

  const set = (key: string, value: unknown) =>
    setCfg((c) => ({ ...c, [key]: value }));

  const numOpts = (arr: number[], suffix: string) =>
    arr.map((n) => ({ label: `${n} ${suffix}`, value: n }));

  // Live draft fed to the preview renderer.
  const draft: WidgetInstance = {
    ...widget,
    size,
    title: title || meta?.name || '',
    config: cfg,
  };

  const previewNode = renderPreview ? renderPreview(draft) : previewSlot;

  const getNum = (key: string, fallback: number): number => {
    const v = cfg[key];
    return typeof v === 'number' ? v : fallback;
  };
  const getBool = (key: string): boolean => cfg[key] !== false;

  return (
    <Modal visible={visible} onHide={onHide} width={760}>
      <ModalHead
        icon="pi-cog"
        title={t('widgetConfig.title')}
        sub={meta ? `${meta.name} · ${meta.cat}` : undefined}
        onClose={onHide}
      />
      <div className="modal__body">
        <div className="config-split">
          <div className="config-preview">
            <div className="config-preview__label">{t('widgetConfig.livePreview')}</div>
            {previewNode}
          </div>
          <div>
            <div className="field">
              <label>{t('widgetConfig.titleField')}</label>
              <InputText
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={meta?.name}
                style={{ width: '100%' }}
              />
            </div>
            <div className="field">
              <label>{t('widgetConfig.size')}</label>
              <SelectButton
                value={size}
                options={SIZE_OPTIONS}
                allowEmpty={false}
                className="selbtn-full"
                onChange={(e) => {
                  if (e.value) setSize(e.value as WidgetSize);
                }}
              />
            </div>

            {meta?.kind === 'list' && (
              <div className="field">
                <label>{t('widgetConfig.rowsToShow')}</label>
                <Dropdown
                  value={getNum('limit', 5)}
                  options={numOpts([3, 4, 5, 6], t('widgetConfig.rowsSuffix'))}
                  style={{ width: '100%' }}
                  onChange={(e) => set('limit', e.value)}
                />
              </div>
            )}

            {meta?.kind === 'chart' && meta.chart === 'line' && (
              <div className="field">
                <label>{t('widgetConfig.period')}</label>
                <SelectButton
                  value={getNum('period', 30)}
                  allowEmpty={false}
                  className="selbtn-full"
                  options={[
                    { label: t('widgetConfig.period7'), value: 7 },
                    { label: t('widgetConfig.period30'), value: 30 },
                    { label: t('widgetConfig.period90'), value: 90 },
                  ]}
                  onChange={(e) => {
                    if (e.value) set('period', e.value);
                  }}
                />
              </div>
            )}

            {meta?.kind === 'feed' && (
              <div className="field">
                <label>{t('widgetConfig.items')}</label>
                <Dropdown
                  value={getNum('limit', 6)}
                  options={numOpts([4, 6, 8], t('widgetConfig.itemsSuffix'))}
                  style={{ width: '100%' }}
                  onChange={(e) => set('limit', e.value)}
                />
              </div>
            )}

            <button
              type="button"
              className="more-toggle"
              onClick={() => setMore(!more)}
            >
              <i
                className={`pi ${more ? 'pi-chevron-down' : 'pi-chevron-right'}`}
                style={{ fontSize: 11 }}
              />
              {more ? t('widgetConfig.fewerOptions') : t('widgetConfig.moreOptions')}
            </button>

            {more && (
              <div className="more-panel">
                {meta?.kind === 'kpi' && (
                  <>
                    <ConfigToggle
                      label={t('widgetConfig.showTrend')}
                      checked={getBool('showTrend')}
                      onChange={(v) => set('showTrend', v)}
                    />
                    <ConfigToggle
                      label={t('widgetConfig.showSpark')}
                      checked={getBool('showSpark')}
                      onChange={(v) => set('showSpark', v)}
                    />
                  </>
                )}
                <div className="field" style={{ marginTop: 8, marginBottom: 0 }}>
                  <label>{t('widgetConfig.drillDown')}</label>
                  <ConfigToggle
                    label={t('widgetConfig.drillDownLabel')}
                    checked={getBool('drill')}
                    onChange={(v) => set('drill', v)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="modal__foot">
        <Button label={t('common.cancel')} text severity="secondary" onClick={onHide} />
        <Button
          label={t('common.save')}
          icon="pi pi-check"
          onClick={() =>
            onSave({ ...widget, size, title: title.trim(), config: cfg })
          }
        />
      </div>
    </Modal>
  );
}

function ConfigToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '6px 0',
        cursor: 'pointer',
        fontSize: 13,
      }}
    >
      <InputSwitch checked={checked} onChange={(e) => onChange(!!e.value)} />
      <span>{label}</span>
    </label>
  );
}
