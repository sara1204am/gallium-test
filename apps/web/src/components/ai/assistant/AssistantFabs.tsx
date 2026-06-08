'use client';

import { useTranslations } from 'next-intl';
import type { LauncherCapability } from './types';

export function AssistantFabs({
  capability,
  open,
  onOpen,
  onSupport,
}: {
  capability: LauncherCapability;
  open: boolean;
  onOpen: () => void;
  onSupport: () => void;
}) {
  const t = useTranslations('aiAssistant');
  return (
    <>
      {/* support widget — secondary, shifted up so the assistant reads as primary */}
      <button type="button" className="ai-fab-support" aria-label={t('launcher.support')} title={t('launcher.support')} onClick={onSupport}>
        <i className="pi pi-question" aria-hidden="true" />
      </button>

      {/* assistant launcher — primary action */}
      {capability !== 'hidden' && !open && (
        <div className="ai-fab-wrap">
          <span className="ai-fab-label">
            {t('launcher.label')} <kbd>⌘J</kbd>
          </span>
          <button
            type="button"
            className="ai-fab"
            aria-label={`${t('launcher.open')} (⌘J)`}
            title={`${t('launcher.open')} · ⌘J`}
            disabled={capability === 'disabled-message'}
            onClick={onOpen}
          >
            <i className="pi pi-sparkles" aria-hidden="true" />
            <span className="ai-fab-badge">
              <span />
            </span>
          </button>
        </div>
      )}
    </>
  );
}
