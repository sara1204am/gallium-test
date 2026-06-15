'use client';

import { useTranslations } from 'next-intl';
import type { AssistantRole } from './types';
import { isWriteRole } from './types';

interface Suggestion {
  icon: string;
  key: string;
}

const WRITE_SUGGESTIONS: Suggestion[] = [
  { icon: 'pi-bell', key: 'createAlert' },
  { icon: 'pi-user-plus', key: 'addBeneficiary' },
  { icon: 'pi-send', key: 'takeMeBeneficiaries' },
  { icon: 'pi-search', key: 'openRecord' },
  { icon: 'pi-question-circle', key: 'reorganiseOffices' },
  { icon: 'pi-palette', key: 'changeTheme' },
];

const READ_SUGGESTIONS: Suggestion[] = [
  { icon: 'pi-send', key: 'takeMeReports' },
  { icon: 'pi-search', key: 'findRecord' },
  { icon: 'pi-question-circle', key: 'exportReport' },
  { icon: 'pi-question-circle', key: 'reviewConsents' },
];

const PORTAL_SUGGESTIONS: Suggestion[] = [
  { icon: 'pi-question-circle', key: 'updateContact' },
  { icon: 'pi-send', key: 'myDocuments' },
  { icon: 'pi-check-circle', key: 'giveConsent' },
];

export function EmptyState({
  role,
  firstName,
  onPick,
}: {
  role: AssistantRole;
  firstName: string;
  onPick: (text: string) => void;
}) {
  const t = useTranslations('aiAssistant');
  const portal = role === 'beneficiary';
  const canWrite = isWriteRole(role);

  const greeting = portal
    ? t('empty.greetingPortal', { name: firstName })
    : t('empty.greeting', { name: firstName });
  const sub = portal ? t('empty.subPortal') : canWrite ? t('empty.subWrite') : t('empty.subRead');
  const suggestions = portal ? PORTAL_SUGGESTIONS : canWrite ? WRITE_SUGGESTIONS : READ_SUGGESTIONS;

  return (
    <div className="ai-empty">
      <div className="ai-empty-mark">
        <i className="pi pi-sparkles" aria-hidden="true" />
      </div>
      <div className="ai-empty-title">{greeting}</div>
      <div className="ai-empty-sub">{sub}</div>
      <div className="ai-suggests">
        {suggestions.map((s) => {
          const text = t(`suggestions.${s.key}`);
          return (
            <button key={s.key} type="button" className="ai-suggest" onClick={() => onPick(text)}>
              <i className={`pi ${s.icon}`} aria-hidden="true" />
              <span>{text}</span>
              <i className="pi pi-arrow-up-right ai-suggest-arrow" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
