'use client';

import { useTranslations } from 'next-intl';
import type { ConnectionState } from './types';

export function PanelHeader({
  connection,
  expanded,
  historyEnabled,
  histActive,
  onNew,
  onHistory,
  onSettings,
  onToggleExpand,
  onClose,
}: {
  connection: ConnectionState;
  expanded: boolean;
  historyEnabled: boolean;
  histActive: boolean;
  onNew: () => void;
  onHistory: () => void;
  onSettings: () => void;
  onToggleExpand: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('aiAssistant');
  const statusLabel =
    connection === 'reconnecting'
      ? t('status.reconnecting')
      : connection === 'offline'
        ? t('status.offline')
        : t('status.connected');
  const dotCls =
    connection === 'reconnecting' ? 'is-reconnecting' : connection === 'offline' ? 'is-offline' : '';

  return (
    <header className="ai-head">
      <div className="ai-head-mark">
        <i className="pi pi-sparkles" aria-hidden="true" />
      </div>
      <div className="ai-head-titles">
        <span className="ai-head-title">{t('panel.title')}</span>
        <span className="ai-head-status">
          <span className={`ai-status-dot ${dotCls}`} />
          {statusLabel}
        </span>
      </div>
      <div className="ai-head-actions">
        <button type="button" className="ai-hbtn" aria-label={t('header.new')} title={t('header.new')} onClick={onNew}>
          <i className="pi pi-plus" aria-hidden="true" />
        </button>
        {historyEnabled && (
          <button
            type="button"
            className={`ai-hbtn${histActive ? ' is-active' : ''}`}
            aria-label={t('header.history')}
            title={t('header.history')}
            onClick={onHistory}
          >
            <i className="pi pi-history" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className="ai-hbtn"
          aria-label={t('header.settings')}
          title={t('header.settings')}
          onClick={onSettings}
        >
          <i className="pi pi-cog" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ai-hbtn"
          aria-label={expanded ? t('header.collapse') : t('header.expand')}
          title={expanded ? t('header.collapse') : t('header.expand')}
          onClick={onToggleExpand}
        >
          <i className={`pi ${expanded ? 'pi-window-minimize' : 'pi-window-maximize'}`} aria-hidden="true" />
        </button>
        <button type="button" className="ai-hbtn" aria-label={t('header.close')} title={t('header.close')} onClick={onClose}>
          <i className="pi pi-times" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
