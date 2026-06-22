'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection } from '@/lib/api/system-settings';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';
import { ToggleSwitch } from '../_components/ToggleSwitch';

// Kept in sync with FONT_FAMILY_IDS (server constants); inlined here to respect
// the server/client import boundary. Labels come from i18n.
const FONT_OPTIONS = ['system', 'inter', 'lato', 'roboto', 'poppins', 'noto'] as const;
type FontId = (typeof FONT_OPTIONS)[number];
const isFontId = (v: string): v is FontId => (FONT_OPTIONS as readonly string[]).includes(v);

export function UxTabClient() {
  const t = useTranslations('adminPages.systemSettings.ux');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [font, setFont] = useState<FontId>('system');
  const [transitions, setTransitions] = useState(true);
  const [disableAvatars, setDisableAvatars] = useState(false);

  useEffect(() => {
    if (!data) return;
    if (isFontId(data.runtime.ux_font_family)) setFont(data.runtime.ux_font_family);
    setTransitions(data.runtime.ux_enable_transitions);
    setDisableAvatars(data.runtime.ux_disable_external_avatars);
  }, [data]);

  const mutate = useMutation({
    mutationFn: () =>
      putSection('ux', {
        ux_font_family: font,
        ux_enable_transitions: transitions,
        ux_disable_external_avatars: disableAvatars,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => toast.error(e instanceof ApiError ? e.code : 'error'),
  });

  const rowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 } as const;

  return (
    <div style={{ maxWidth: 460 }}>
      <p className="ss-desc">{t('description')}</p>
      <FieldLabel>{t('font')}</FieldLabel>
      <select
        value={font}
        onChange={(e) => {
          if (isFontId(e.target.value)) setFont(e.target.value);
        }}
        style={{ width: 220, padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius, 6px)', fontSize: 13, marginBottom: 20 }}
      >
        {FONT_OPTIONS.map((id) => (
          <option key={id} value={id}>
            {t(`fonts.${id}`)}
          </option>
        ))}
      </select>
      <div style={rowStyle}>
        <span style={{ fontSize: 13 }}>{t('transitions')}</span>
        <ToggleSwitch checked={transitions} onChange={setTransitions} ariaLabel={t('transitions')} />
      </div>
      <div style={rowStyle}>
        <span style={{ fontSize: 13 }}>{t('disableAvatars')}</span>
        <ToggleSwitch checked={disableAvatars} onChange={setDisableAvatars} ariaLabel={t('disableAvatars')} />
      </div>
      <ActionBar
        primary={
          <button type="button" className="ss-btn-primary" disabled={mutate.isPending} onClick={() => mutate.mutate()}>
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        }
      />
    </div>
  );
}
