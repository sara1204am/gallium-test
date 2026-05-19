'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useContextualHelp } from '@/hooks/useContextualHelp';

interface ContextualHelpPanelProps {
  module: string;
  language?: string;
}

export function ContextualHelpPanel({ module, language }: ContextualHelpPanelProps) {
  const { loading, error, ask } = useContextualHelp();
  const t = useTranslations('contextualHelp');
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [actions, setActions] = useState<string[]>([]);

  const handleAsk = async () => {
    if (!question.trim()) return;
    const result = await ask(module, question.trim(), language);
    if (result) {
      setAnswer(result.answer);
      setActions(result.relatedActions ?? []);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-gray-300 text-gray-500 hover:bg-gray-100 text-sm font-medium"
        aria-label={t('openLabel')}
      >
        ?
      </button>
    );
  }

  return (
    <div className="fixed right-4 bottom-4 z-50 w-80 rounded-xl shadow-2xl bg-white border border-gray-200 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
        <span className="font-semibold text-sm text-gray-800">{t('heading', { module })}</span>
        <button
          type="button"
          onClick={() => { setOpen(false); setAnswer(null); setQuestion(''); }}
          className="text-gray-400 hover:text-gray-600 text-lg leading-none"
          aria-label={t('closeLabel')}
        >
          ×
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 max-h-72">
        {answer && (
          <p className="text-sm text-gray-700 leading-relaxed">{answer}</p>
        )}
        {actions.length > 0 && (
          <ul className="space-y-1">
            {actions.map((a) => (
              <li key={a} className="text-xs text-blue-600">→ {a}</li>
            ))}
          </ul>
        )}
        {error && (
          <p className="text-xs text-red-500">
            {error === 'ai_feature_disabled' ? t('errorDisabled') : t('errorUnreachable')}
          </p>
        )}
      </div>

      <div className="px-4 py-3 border-t border-gray-100">
        <div className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void handleAsk(); }}
            placeholder={t('placeholder')}
            className="flex-1 text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-400"
            disabled={loading}
          />
          <button
            type="button"
            onClick={() => void handleAsk()}
            disabled={loading || !question.trim()}
            className="px-3 py-2 text-sm rounded-lg bg-blue-600 text-white disabled:opacity-50 hover:bg-blue-700 transition-colors"
          >
            {loading ? '…' : t('ask')}
          </button>
        </div>
      </div>
    </div>
  );
}
