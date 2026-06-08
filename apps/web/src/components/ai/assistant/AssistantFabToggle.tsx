'use client';

import { useTranslations } from 'next-intl';
import { useAssistantStore } from './store';

/** Topbar control that shows/hides the floating assistant launcher. */
export function AssistantFabToggle() {
  const t = useTranslations('aiAssistant');
  const fabsVisible = useAssistantStore((s) => s.fabsVisible);
  const toggleFabs = useAssistantStore((s) => s.toggleFabs);
  return (
    <button
      type="button"
      onClick={toggleFabs}
      aria-pressed={fabsVisible}
      title={fabsVisible ? t('launcher.toggleOff') : t('launcher.toggleOn')}
      aria-label={fabsVisible ? t('launcher.toggleOff') : t('launcher.toggleOn')}
      className={[
        'p-2 rounded-md transition-colors no-underline',
        fabsVisible
          ? 'text-blue-600 bg-blue-50 dark:bg-blue-950'
          : 'text-gray-400 dark:text-gray-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950',
      ].join(' ')}
    >
      <i className={fabsVisible ? 'pi pi-star-fill' : 'pi pi-star'} />
    </button>
  );
}
