'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAICapability } from '@/hooks/useAICapability';
import { me } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { type UserAiSettingsDto, getAiSettings, putAiSettings } from '@/lib/api/ai-settings';
import { type AssistantRole, type AssistantSettings, DEFAULT_SETTINGS, type LauncherCapability } from './types';
import { useAssistantStore } from './store';
import { useFabDockStore } from '@/store/fab-dock.store';
import { useAssistant } from './useAssistant';
import { useBackendEngine } from './useBackendEngine';
import { AssistantFabs } from './AssistantFabs';
import { AssistantPanel } from './AssistantPanel';
import { AssistantSettingsModal } from './AssistantSettingsModal';

const KNOWN_ROLES: AssistantRole[] = ['superadmin', 'admin', 'editor', 'viewer', 'auditor', 'beneficiary'];

function resolveRole(roles: string[]): AssistantRole {
  return (roles.find((r) => KNOWN_ROLES.includes(r as AssistantRole)) as AssistantRole) ?? 'viewer';
}

function dtoToSettings(d: UserAiSettingsDto): AssistantSettings {
  return {
    apiKey: '', // write-only — never returned
    baseUrl: d.baseUrl,
    model: d.model,
    embeddingModel: d.embeddingModel,
    featuresEnabled: d.featuresEnabled,
    feedbackOptIn: d.feedbackOptIn,
    memoryOptIn: d.memoryOptIn,
    historyOptIn: d.historyOptIn,
    hasApiKey: d.hasApiKey,
  };
}

export function AssistantWidget() {
  const [mounted, setMounted] = useState(false);
  const [role, setRole] = useState<AssistantRole>('viewer');
  const [firstName, setFirstName] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const t = useTranslations('aiAssistant');

  const cap = useAICapability('ai.agent');
  // The shared AICapabilityProvider fetches once on mount and goes stale after a
  // client-side login (it 401s on /login, then never refetches → ai.agent stays
  // hidden and the launcher never shows even with the topbar toggle on). The
  // widget only mounts inside the authed dashboard, so fetch fresh here and
  // prefer it over the (possibly stale) provider value.
  const capQuery = useQuery({
    queryKey: ['ai-capabilities'],
    queryFn: async () => {
      const r = await fetch('/api/ai/capabilities', { credentials: 'include' });
      if (!r.ok) throw new Error(`cap_${r.status}`);
      return (await r.json()) as {
        capabilities?: Record<string, { enabled: boolean; visibility: 'hidden' | 'disabled-message' }>;
      };
    },
    staleTime: 60_000,
    retry: 1,
  });
  const effCap = capQuery.data?.capabilities?.['ai.agent'] ?? cap;
  const launcherCapability: LauncherCapability = effCap.enabled ? 'enabled' : effCap.visibility;

  const fabsVisible = useAssistantStore((s) => s.fabsVisible);
  const dockCollapsed = useFabDockStore((s) => s.collapsed);
  const open = useAssistantStore((s) => s.open);
  const closing = useAssistantStore((s) => s.closing);
  const expanded = useAssistantStore((s) => s.expanded);
  const openPanel = useAssistantStore((s) => s.openPanel);
  const closePanel = useAssistantStore((s) => s.closePanel);
  const toggleOpen = useAssistantStore((s) => s.toggleOpen);
  const toggleExpanded = useAssistantStore((s) => s.toggleExpanded);

  const qc = useQueryClient();
  // retry:false — if /api/ai/settings is unavailable (e.g. migration not yet
  // applied) the widget degrades to DEFAULT_SETTINGS without retry storms.
  const settingsQuery = useQuery({
    queryKey: ['ai-settings'],
    queryFn: getAiSettings,
    staleTime: 60_000,
    retry: false,
  });
  const settings: AssistantSettings = settingsQuery.data ? dtoToSettings(settingsQuery.data) : DEFAULT_SETTINGS;

  const engine = useBackendEngine();
  const a = useAssistant(role, settings, engine);

  const saveMutation = useMutation({
    mutationFn: putAiSettings,
    onSuccess: (dto) => {
      qc.setQueryData(['ai-settings'], dto);
      a.addToast({ kind: 'success', text: t('toast.settingsSaved') });
    },
    onError: () => a.addToast({ kind: 'error', text: t('toast.settingsError') }),
  });

  const handleSaveSettings = (form: AssistantSettings) => {
    saveMutation.mutate({
      apiKey: form.apiKey || undefined,
      baseUrl: form.baseUrl,
      model: form.model,
      embeddingModel: form.embeddingModel,
      featuresEnabled: form.featuresEnabled,
      feedbackOptIn: form.feedbackOptIn,
      memoryOptIn: form.memoryOptIn,
      historyOptIn: form.historyOptIn,
    });
  };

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
        else if (open) closePanel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [launcherCapability, settingsOpen, open, toggleOpen, closePanel]);

  if (!mounted || launcherCapability === 'hidden') return null;

  return createPortal(
    <div className="ai-assistant-root">
      {fabsVisible && !dockCollapsed && (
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
          showFeedback={settings.feedbackOptIn}
          historyEnabled={settings.historyOptIn}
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
          initial={settings}
          onSave={handleSaveSettings}
          onClose={() => setSettingsOpen(false)}
          onToast={a.addToast}
        />
      )}
    </div>,
    document.body,
  );
}
