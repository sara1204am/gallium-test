'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection, type AdminAllSettings } from '@/lib/api/system-settings';
import { ThemeCard } from './theme-card';
import { ColorField } from '../_components/ColorField';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';
import { autoDarkColors } from '@/lib/theme-utils';

interface ThemeTokens {
  primary: string;
  primaryFg: string;
  bg: string;
  fg: string;
  border: string;
  muted: string;
  danger: string;
  radius: string;
}

const BUILTIN_THEMES = [
  {
    id: 'default',
    light: { primary: '#2563eb', primaryFg: '#ffffff', bg: '#ffffff', fg: '#0f172a', border: '#e2e8f0', muted: '#64748b', danger: '#ef4444', radius: '6px' },
    dark:  { primary: '#818cf8', primaryFg: '#0f172a', bg: '#0f172a', fg: '#e2e8f0', border: '#334155', muted: '#94a3b8', danger: '#ef4444', radius: '6px' },
  },
  {
    id: 'ocean',
    light: { primary: '#0891b2', primaryFg: '#ffffff', bg: '#f0f9ff', fg: '#0f172a', border: '#e2e8f0', muted: '#64748b', danger: '#ef4444', radius: '8px' },
    dark:  { primary: '#22d3ee', primaryFg: '#0c1623', bg: '#0c1623', fg: '#e0f7fa', border: '#1e3a4a', muted: '#67b9cc', danger: '#ef4444', radius: '8px' },
  },
  {
    id: 'forest',
    light: { primary: '#059669', primaryFg: '#ffffff', bg: '#f0fdf4', fg: '#0f172a', border: '#e2e8f0', muted: '#64748b', danger: '#ef4444', radius: '4px' },
    dark:  { primary: '#34d399', primaryFg: '#051a0b', bg: '#051a0b', fg: '#d1fae5', border: '#1a3828', muted: '#6cb892', danger: '#ef4444', radius: '4px' },
  },
  {
    id: 'sunset',
    light: { primary: '#d97706', primaryFg: '#ffffff', bg: '#fffbeb', fg: '#0f172a', border: '#e2e8f0', muted: '#64748b', danger: '#ef4444', radius: '10px' },
    dark:  { primary: '#fb923c', primaryFg: '#1c1006', bg: '#1c1006', fg: '#fed7aa', border: '#3d2010', muted: '#b5754a', danger: '#ef4444', radius: '10px' },
  },
] as const;

const DEFAULT_CUSTOM_COLORS: ThemeTokens = BUILTIN_THEMES[0].light;

export function ThemesTabClient() {
  const t = useTranslations('adminPages.systemSettings.themes');
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [previewMode, setPreviewMode] = useState<'light' | 'dark'>('light');
  const [defaultId, setDefaultId] = useState<string>('default');
  const [customColors, setCustomColors] = useState<ThemeTokens>(DEFAULT_CUSTOM_COLORS);

  // Sync from server data via useEffect to avoid calling setState during render
  useEffect(() => {
    if (!data) return;
    setDefaultId(data.themes.defaultId);
    setPreviewMode(data.themes.mode);
    if (data.themes.customColors && Object.keys(data.themes.customColors).length > 0) {
      setCustomColors(data.themes.customColors as unknown as ThemeTokens);
    }
  }, [data]);

  const mutate = useMutation({
    mutationFn: () =>
      putSection<{ themes: AdminAllSettings['themes'] }>('themes', {
        defaultId,
        mode: previewMode,
        customColors: defaultId === 'custom' ? customColors : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiError ? e.code : 'error');
    },
  });

  if (isLoading) return <p>{t('loading')}</p>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{t('title')}</h3>
        <div style={{ display: 'flex', background: 'var(--color-border)', borderRadius: 7, padding: 2 }}>
          {(['light', 'dark'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPreviewMode(m)}
              style={{
                padding: '4px 12px', borderRadius: 5, border: 'none', cursor: 'pointer', fontSize: 12,
                background: previewMode === m ? 'var(--color-bg)' : 'transparent',
                color: previewMode === m ? 'var(--color-fg)' : 'var(--color-muted)',
              }}
            >
              {t(m)}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
        {BUILTIN_THEMES.map((th) => (
          <ThemeCard
            key={th.id}
            id={th.id}
            label={t(`names.${th.id}`)}
            colors={th[previewMode]}
            active={defaultId === th.id}
            onSelect={() => setDefaultId(th.id)}
            setDefaultLabel={t('setDefault')}
            defaultLabel={t('default')}
          />
        ))}
        <ThemeCard
          id="custom"
          label={t('names.custom')}
          colors={previewMode === 'light' ? customColors : autoDarkColors(customColors)}
          active={defaultId === 'custom'}
          onSelect={() => setDefaultId('custom')}
          setDefaultLabel={t('setDefault')}
          defaultLabel={t('default')}
        />
      </div>

      {defaultId === 'custom' && (
        <div style={{
          background: 'var(--color-surface, #f8fafc)',
          border: '1px solid var(--color-border)',
          borderRadius: 10,
          padding: 20,
          marginTop: 20,
          overflow: 'hidden',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
            <div>
              <h4 style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>{t('customTitle')}</h4>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--color-muted)' }}>{t('customHelper')}</p>
            </div>
            <button
              type="button"
              className="ss-btn-secondary"
              onClick={() => setCustomColors(DEFAULT_CUSTOM_COLORS)}
              style={{ flexShrink: 0 }}
            >
              {t('resetCustom')}
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
            {(['primary', 'primaryFg', 'bg', 'fg', 'border', 'muted', 'danger'] as const).map((k) => (
              <ColorField
                key={k}
                label={t(`tokens.${k}`)}
                value={customColors[k]}
                onChange={(v) => setCustomColors({ ...customColors, [k]: v })}
              />
            ))}
            <label style={{ minWidth: 0 }}>
              <FieldLabel>{t('tokens.radius')}</FieldLabel>
              <InputText
                value={customColors.radius}
                onChange={(e) => setCustomColors({ ...customColors, radius: e.target.value })}
                style={{ width: '100%', minWidth: 0 }}
              />
            </label>
          </div>
        </div>
      )}

      <ActionBar
        secondary={
          <button
            type="button"
            className="ss-btn-secondary"
            onClick={() => {
              setDefaultId('default');
              setPreviewMode('light');
              setCustomColors(DEFAULT_CUSTOM_COLORS);
            }}
          >
            {t('reset')}
          </button>
        }
        primary={
          <button
            type="button"
            className="ss-btn-primary"
            disabled={mutate.isPending}
            onClick={() => mutate.mutate()}
          >
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        }
      />
    </div>
  );
}
