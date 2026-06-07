'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useAICapability } from '@/hooks/useAICapability';
import { me } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import type { AssistantRole, LauncherCapability } from './types';
import { useAssistantStore } from './store';
import { useAssistant } from './useAssistant';
import { AssistantFabs } from './AssistantFabs';
import { AssistantPanel } from './AssistantPanel';
import { AssistantSettingsModal } from './AssistantSettingsModal';
import { PrefillModal } from './PrefillModal';
import { AssistantToasts } from './AssistantToasts';

const KNOWN_ROLES: AssistantRole[] = ['superadmin', 'admin', 'editor', 'viewer', 'auditor', 'beneficiary'];

function resolveRole(roles: string[]): AssistantRole {
  return (roles.find((r) => KNOWN_ROLES.includes(r as AssistantRole)) as AssistantRole) ?? 'viewer';
}

export function AssistantWidget() {
  const [mounted, setMounted] = useState(false);
  const [role, setRole] = useState<AssistantRole>('viewer');
  const [firstName, setFirstName] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const t = useTranslations('aiAssistant');

  const cap = useAICapability('ai.agent');
  const launcherCapability: LauncherCapability = cap.enabled ? 'enabled' : cap.visibility;

  const fabsVisible = useAssistantStore((s) => s.fabsVisible);
  const open = useAssistantStore((s) => s.open);
  const closing = useAssistantStore((s) => s.closing);
  const expanded = useAssistantStore((s) => s.expanded);
  const openPanel = useAssistantStore((s) => s.openPanel);
  const closePanel = useAssistantStore((s) => s.closePanel);
  const toggleOpen = useAssistantStore((s) => s.toggleOpen);
  const toggleExpanded = useAssistantStore((s) => s.toggleExpanded);

  const a = useAssistant(role);

  useEffect(() => setMounted(true), []);

  // current user (role + first name) for capability gating + onboarding
  useEffect(() => {
    let active = true;
    me()
      .then((r) => {
        if (!active) return;
        setRole(resolveRole(r.user.roles ?? []));
        setFirstName(r.user.firstName || r.user.email.split('@')[0] || '');
      })
      .catch((err) => {
        // biome-ignore lint/suspicious/noConsole: surface unexpected (non-401) auth failures, matching AppShell.
        if (!(err instanceof ApiError && err.status === 401)) console.error('AssistantWidget: failed to load user', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // ⌘J / Ctrl+J toggles the panel (⌘K is reserved for the command palette).
  // Esc closes the topmost layer: settings → prefill → panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        if (launcherCapability === 'hidden') return;
        e.preventDefault();
        toggleOpen();
      } else if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (a.prefill) a.closePrefill();
        else if (open) closePanel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [launcherCapability, settingsOpen, a.prefill, a.closePrefill, open, toggleOpen, closePanel]);

  if (!mounted || launcherCapability === 'hidden') return null;

  return createPortal(
    <div className="ai-assistant-root">
      {fabsVisible && (
        <AssistantFabs
          capability={launcherCapability}
          open={open}
          onOpen={() => openPanel()}
          onSupport={() => a.addToast({ kind: 'info', text: t('launcher.supportToast') })}
        />
      )}

      {open && (
        <AssistantPanel
          closing={closing}
          expanded={expanded}
          connection="connected"
          messages={a.messages}
          role={role}
          firstName={firstName}
          byo={a.byo}
          cost={a.cost}
          sending={a.sending}
          micState={a.micState}
          input={a.input}
          error={a.error}
          limitReached={a.limitReached}
          privacyDismissed={a.privacyDismissed}
          showFeedback={a.settings.feedbackOptIn}
          historyEnabled={a.settings.historyOptIn}
          conversations={a.conversations}
          activeConvId={a.activeConvId}
          onClose={closePanel}
          onToggleExpand={toggleExpanded}
          onNew={a.newConversation}
          onOpenSettings={() => setSettingsOpen(true)}
          onSend={() => a.sendMessage()}
          onChangeInput={a.setInput}
          onPickSuggestion={(text) => a.sendMessage(text)}
          onConfirmCard={a.onConfirmCard}
          onVote={a.onVote}
          onMicToggle={a.onMicToggle}
          onRetry={a.onRetry}
          onDismissPrivacy={a.dismissPrivacy}
          onSelectConv={a.selectConversation}
        />
      )}

      {settingsOpen && (
        <AssistantSettingsModal
          role={role}
          initial={a.settings}
          onSave={a.setSettings}
          onClose={() => setSettingsOpen(false)}
          onToast={a.addToast}
        />
      )}

      {a.prefill && <PrefillModal card={a.prefill} onClose={a.closePrefill} onSaved={a.onPrefillSaved} />}

      <AssistantToasts items={a.toasts} onDismiss={a.dismissToast} />
    </div>,
    document.body,
  );
}
