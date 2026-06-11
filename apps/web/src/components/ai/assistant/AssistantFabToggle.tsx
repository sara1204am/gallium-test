'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAssistantStore } from './store';

/** Topbar control that shows/hides the floating assistant launcher. */
export function AssistantFabToggle() {
  const t = useTranslations('aiAssistant');
  const fabsVisible = useAssistantStore((s) => s.fabsVisible);
  const toggleFabs = useAssistantStore((s) => s.toggleFabs);
  // The store's `fabsVisible` is seeded from `localStorage` on the client but
  // from a hard-coded `true` on the server, so rendering it directly produces
  // a hydration mismatch when a returning user has hidden the FABs. Render a
  // stable "visible" state during the first client render and reconcile after
  // mount — the toggle still works the moment JS is interactive.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const renderVisible = mounted ? fabsVisible : true;
  return (
    <button
      type="button"
      onClick={toggleFabs}
      aria-pressed={renderVisible}
      title={renderVisible ? t('launcher.toggleOff') : t('launcher.toggleOn')}
      aria-label={renderVisible ? t('launcher.toggleOff') : t('launcher.toggleOn')}
      className={[
        'p-2 rounded-md transition-colors no-underline',
        renderVisible
          ? 'text-blue-600 bg-blue-50 dark:bg-blue-950'
          : 'text-gray-400 dark:text-gray-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950',
      ].join(' ')}
    >
      <i className={renderVisible ? 'pi pi-star-fill' : 'pi pi-star'} />
    </button>
  );
}
