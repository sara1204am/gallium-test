'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ActionCard as ActionCardType, AssistantMessage, AssistantRole, ConnectionState, Conversation, Cost, MicState } from './types';
import { PanelHeader } from './PanelHeader';
import { MessageList } from './MessageList';
import { ConversationHistory } from './ConversationHistory';
import { InputBar } from './InputBar';
import { Banner } from './Banner';
import { PrivacyNotice } from './PrivacyNotice';
import { CostMeter } from './CostMeter';

export interface AssistantPanelProps {
  closing: boolean;
  expanded: boolean;
  connection: ConnectionState;
  messages: AssistantMessage[];
  role: AssistantRole;
  firstName: string;
  byo: boolean;
  cost: Cost;
  sending: boolean;
  micState: MicState;
  input: string;
  error: { title: string; text: string } | null;
  limitReached: boolean;
  privacyDismissed: boolean;
  showFeedback: boolean;
  historyEnabled: boolean;
  conversations: Conversation[];
  activeConvId: string | null;
  onClose: () => void;
  onToggleExpand: () => void;
  onNew: () => void;
  onOpenSettings: () => void;
  onSend: () => void;
  onChangeInput: (v: string) => void;
  onPickSuggestion: (text: string) => void;
  onConfirmCard: (card: ActionCardType) => void;
  onVote: (msgId: string, vote: 'up' | 'down') => void;
  onMicToggle: () => void;
  onRetry: () => void;
  onDismissPrivacy: () => void;
  onSelectConv: (id: string) => void;
}

export function AssistantPanel(props: AssistantPanelProps) {
  const {
    closing, expanded, connection, messages, role, firstName, byo, cost,
    sending, micState, input, error, limitReached, privacyDismissed,
    showFeedback, historyEnabled, conversations, activeConvId,
    onClose, onToggleExpand, onNew, onOpenSettings, onSend, onChangeInput,
    onPickSuggestion, onConfirmCard, onVote, onMicToggle, onRetry, onDismissPrivacy, onSelectConv,
  } = props;

  const t = useTranslations('aiAssistant');
  const [histOpen, setHistOpen] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  // Focus the panel on open (focus-trap-ish entry).
  useEffect(() => {
    if (panelRef.current) panelRef.current.focus();
  }, []);

  const overlayHistory = histOpen && !expanded && historyEnabled;

  return (
    <>
      <div className="ai-scrim" onClick={onClose} aria-hidden="true" />
      <section
        ref={panelRef}
        className={`ai-panel${expanded ? ' is-expanded' : ''}${closing ? ' is-closing' : ''}`}
        role="dialog"
        aria-label={t('panel.ariaLabel')}
        tabIndex={-1}
      >
        <PanelHeader
          connection={connection}
          expanded={expanded}
          historyEnabled={historyEnabled}
          histActive={histOpen || expanded}
          onNew={onNew}
          onHistory={() => setHistOpen((v) => !v)}
          onSettings={onOpenSettings}
          onToggleExpand={onToggleExpand}
          onClose={onClose}
        />
        <div className="ai-body">
          {expanded && historyEnabled && (
            <ConversationHistory
              conversations={conversations}
              activeId={activeConvId}
              onSelect={onSelectConv}
              onNew={onNew}
            />
          )}
          <div className="ai-conv-col" style={{ position: 'relative' }}>
            {overlayHistory && (
              <ConversationHistory
                conversations={conversations}
                activeId={activeConvId}
                onSelect={(id) => {
                  onSelectConv(id);
                  setHistOpen(false);
                }}
                onNew={() => {
                  onNew();
                  setHistOpen(false);
                }}
                asOverlay
                onClose={() => setHistOpen(false)}
              />
            )}
            <MessageList
              messages={messages}
              role={role}
              firstName={firstName}
              onPickSuggestion={onPickSuggestion}
              onConfirmCard={onConfirmCard}
              onVote={onVote}
              showFeedback={showFeedback}
              error={error}
              onRetry={onRetry}
            />
            <div className="ai-foot">
              {limitReached && <Banner kind="warn" text={t('banner.limit')} />}
              {!privacyDismissed && messages.length > 0 && <PrivacyNotice byo={byo} onDismiss={onDismissPrivacy} />}
              <CostMeter used={cost.used} limit={cost.limit} byo={byo} />
              <InputBar
                value={input}
                onChange={onChangeInput}
                onSend={onSend}
                sending={sending}
                micState={micState}
                onMicToggle={onMicToggle}
                disabled={limitReached}
                limitReached={limitReached}
              />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
