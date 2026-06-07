'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  ActionCard,
  AssistantMessage,
  AssistantRole,
  AssistantSettings,
  Conversation,
  Cost,
  FormCard,
  ToastItem,
} from './types';
import { DEFAULT_SETTINGS } from './types';
import { sampleConversations, simulatedEngine, transcriptFor } from './engine';
import { useAssistantStore } from './store';

let _id = 0;
const uid = () => `m${++_id}`;

const STREAM_LEAD_MS = 600;
const STREAM_TOKEN_MS = 30;
const TOAST_TTL_MS = 3600;
const MIC_TRANSCRIBE_MS = 1300;

/** Conversation state + behaviour for the assistant panel (slice-1, simulated engine). */
export function useAssistant(role: AssistantRole) {
  const t = useTranslations('aiAssistant');
  const expanded = useAssistantStore((s) => s.expanded);
  const setExpanded = useAssistantStore((s) => s.setExpanded);

  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [micState, setMicState] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [cost, setCost] = useState<Cost>({ used: 1240, limit: 20000 });
  const [error, setError] = useState<{ title: string; text: string } | null>(null);
  const [privacyDismissed, setPrivacyDismissed] = useState(false);
  const [prefill, setPrefill] = useState<FormCard | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [conversations] = useState<Conversation[]>(() => sampleConversations());
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [lastUser, setLastUser] = useState('');
  const [settings, setSettings] = useState<AssistantSettings>(DEFAULT_SETTINGS);

  const streamRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const leadRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearStream = useCallback(() => {
    if (streamRef.current) clearInterval(streamRef.current);
    if (leadRef.current) clearTimeout(leadRef.current);
    streamRef.current = null;
    leadRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      clearStream();
      for (const id of toastTimers.current) clearTimeout(id);
    };
  }, [clearStream]);

  const byo = !!settings.baseUrl && !!settings.apiKey;
  const limitReached = cost.used >= cost.limit;

  const addToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = uid();
    setToasts((ts) => [...ts, { id, ...toast }]);
    const timer = setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), TOAST_TTL_MS);
    toastTimers.current.push(timer);
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((ts) => ts.filter((x) => x.id !== id)), []);

  const respond = useCallback(
    (text: string) => {
      const aId = uid();
      setMessages((m) => [...m, { id: aId, role: 'assistant', content: '', streaming: true, ts: Date.now() }]);
      setSending(true);

      void Promise.resolve(
        simulatedEngine.respond({ text, role, features: settings.featuresEnabled }),
      ).then((resp) => {
        const tokens = resp.text.match(/\S+\s*/g) || [resp.text];
        let i = 0;
        leadRef.current = setTimeout(() => {
          streamRef.current = setInterval(() => {
            i++;
            const partial = tokens.slice(0, i).join('');
            setMessages((m) => m.map((x) => (x.id === aId ? { ...x, content: partial } : x)));
            if (i >= tokens.length) {
              clearStream();
              setMessages((m) =>
                m.map((x) =>
                  x.id === aId ? { ...x, streaming: false, citations: resp.citations, cards: resp.cards } : x,
                ),
              );
              setCost((c) => ({ ...c, used: Math.min(c.limit, c.used + 120 + tokens.length * 7) }));
              setSending(false);
            }
          }, STREAM_TOKEN_MS);
        }, STREAM_LEAD_MS);
      });
    },
    [role, settings.featuresEnabled, clearStream],
  );

  const sendMessage = useCallback(
    (raw?: string) => {
      const text = (raw ?? input).trim();
      if (!text || sending || limitReached) return;
      setError(null);
      setMessages((m) => [...m, { id: uid(), role: 'user', content: text, ts: Date.now() }]);
      setLastUser(text);
      setInput('');
      respond(text);
    },
    [input, sending, limitReached, respond],
  );

  const onRetry = useCallback(() => {
    setError(null);
    if (lastUser) respond(lastUser);
  }, [lastUser, respond]);

  const onMicToggle = useCallback(() => {
    if (!settings.featuresEnabled.voice) {
      addToast({ kind: 'error', text: t('input.voiceOff') });
      return;
    }
    if (micState === 'idle') setMicState('recording');
    else if (micState === 'recording') {
      setMicState('transcribing');
      setTimeout(() => {
        const dictated = t('suggestions.createAlert');
        setInput((v) => (v ? `${v} ` : '') + dictated);
        setMicState('idle');
      }, MIC_TRANSCRIBE_MS);
    }
  }, [settings.featuresEnabled.voice, micState, addToast, t]);

  const onConfirmCard = useCallback(
    (card: ActionCard) => {
      if (card.type === 'navigate' || card.type === 'record') {
        // Prototype behaviour: surface intent + collapse. Real router.push wiring
        // lands with the prefill-routes slice.
        addToast({ kind: 'info', text: t('toast.navigating', { title: card.title }) });
        if (expanded) setExpanded(false);
      } else if (card.type === 'report') {
        addToast({ kind: 'success', text: t('toast.reportDownloaded') });
      } else {
        setPrefill(card);
      }
    },
    [addToast, t, expanded, setExpanded],
  );

  const onPrefillSaved = useCallback(
    (isAlert: boolean) => {
      setPrefill(null);
      addToast({ kind: 'success', text: isAlert ? t('toast.alertScheduled') : t('toast.beneficiarySaved') });
    },
    [addToast, t],
  );

  const onVote = useCallback((msgId: string, vote: 'up' | 'down') => {
    setMessages((m) => m.map((x) => (x.id === msgId ? { ...x, vote } : x)));
  }, []);

  const newConversation = useCallback(() => {
    clearStream();
    setMessages([]);
    setActiveConvId(null);
    setSending(false);
    setError(null);
    setInput('');
  }, [clearStream]);

  const selectConversation = useCallback(
    (id: string) => {
      clearStream();
      setMessages(transcriptFor(id, uid, Date.now()));
      setActiveConvId(id);
      setSending(false);
      setError(null);
    },
    [clearStream],
  );

  return {
    // state
    messages,
    input,
    sending,
    micState,
    cost,
    error,
    privacyDismissed,
    prefill,
    toasts,
    conversations,
    activeConvId,
    settings,
    byo,
    limitReached,
    // setters / handlers
    setInput,
    setSettings,
    sendMessage,
    onRetry,
    onMicToggle,
    onConfirmCard,
    onPrefillSaved,
    onVote,
    newConversation,
    selectConversation,
    addToast,
    dismissToast,
    dismissPrivacy: () => setPrivacyDismissed(true),
    closePrefill: () => setPrefill(null),
  };
}
