'use client';

import { useState, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';

interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  allowedSlugs: string[];
  rateLimit: number;
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface CreateResult {
  id: string;
  name: string;
  prefix: string;
  allowedSlugs: string[];
  fullKey: string;
}

async function fetchKeys(): Promise<ApiKeyRecord[]> {
  const res = await fetch('/api/reports/api-keys');
  if (!res.ok) throw new Error('Failed to load API keys');
  return res.json() as Promise<ApiKeyRecord[]>;
}

async function createKey(body: {
  name: string;
  allowedSlugs: string[];
  rateLimit?: number;
}): Promise<CreateResult> {
  const res = await fetch('/api/reports/api-keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Failed to create API key');
  return res.json() as Promise<CreateResult>;
}

async function revokeKey(id: string): Promise<void> {
  const res = await fetch(`/api/reports/api-keys/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to revoke API key');
}

export default function ApiKeysPanel() {
  const t = useTranslations('reports.admin.apiKeys');
  const qc = useQueryClient();

  const { data: keys, isLoading } = useQuery({ queryKey: ['report-api-keys'], queryFn: fetchKeys });

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSlugs, setNewSlugs] = useState('');
  const [newRateLimit, setNewRateLimit] = useState<number>(60);

  // One-time key display (shown after successful creation)
  const [createdKey, setCreatedKey] = useState<CreateResult | null>(null);

  const createMutation = useMutation({
    mutationFn: createKey,
    onSuccess: (result) => {
      setShowCreate(false);
      setNewName('');
      setNewSlugs('');
      setNewRateLimit(60);
      setCreatedKey(result);
      qc.invalidateQueries({ queryKey: ['report-api-keys'] });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: revokeKey,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['report-api-keys'] }),
  });

  const handleCreate = useCallback(() => {
    if (!newName.trim()) return;
    createMutation.mutate({
      name: newName.trim(),
      allowedSlugs: newSlugs.split(',').map((s) => s.trim()).filter(Boolean),
      rateLimit: newRateLimit,
    });
  }, [newName, newSlugs, newRateLimit, createMutation]);

  const handleCloseCreate = useCallback(() => {
    if (createMutation.isPending) return;
    setShowCreate(false);
    setNewName('');
    setNewSlugs('');
    setNewRateLimit(60);
  }, [createMutation.isPending]);

  const createFooter = (
    <div className="flex justify-end gap-2">
      <Button
        label={t('cancel')}
        severity="secondary"
        outlined
        onClick={handleCloseCreate}
        disabled={createMutation.isPending}
      />
      <Button
        label={createMutation.isPending ? t('creating') : t('create')}
        icon="pi pi-key"
        onClick={handleCreate}
        loading={createMutation.isPending}
        disabled={!newName.trim()}
      />
    </div>
  );

  return (
    <div className="space-y-6">
      {/* One-time key display — shown after successful creation */}
      {createdKey && (
        <div className="rounded-lg border border-[var(--color-success)] bg-green-50 dark:bg-green-950/40 p-4">
          <p className="mb-1 text-sm font-semibold text-[var(--color-success)]">{t('keyCreated')}</p>
          <p className="mb-2 text-xs text-[var(--color-success)]">{t('keyCreatedHint')}</p>
          <code className="block break-all rounded bg-[var(--color-surface)] px-3 py-2 font-mono text-xs text-[var(--color-fg)] shadow-inner">
            {createdKey.fullKey}
          </code>
          <button
            type="button"
            onClick={() => setCreatedKey(null)}
            className="mt-3 text-xs text-[var(--color-success)] underline"
          >
            {t('dismiss')}
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex items-center justify-between">
        <span />
        <Button
          label={t('addKey')}
          icon="pi pi-plus"
          onClick={() => setShowCreate(true)}
        />
      </div>

      {/* Keys table */}
      {isLoading ? (
        <p className="text-muted-foreground text-sm">{t('loading')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-[var(--color-muted)]">
              <th className="py-2 pr-4">{t('columns.name')}</th>
              <th className="py-2 pr-4">{t('columns.prefix')}</th>
              <th className="py-2 pr-4">{t('columns.slugs')}</th>
              <th className="py-2 pr-4">{t('columns.rateLimit')}</th>
              <th className="py-2 pr-4">{t('columns.lastUsed')}</th>
              <th className="py-2">{t('columns.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {(keys ?? []).map((key) => (
              <tr key={key.id} className="border-b hover:bg-[var(--color-surface-2)]">
                <td className="py-2 pr-4 font-medium">{key.name}</td>
                <td className="py-2 pr-4 font-mono text-xs">{key.prefix}…</td>
                <td className="py-2 pr-4 text-xs">{key.allowedSlugs.join(', ')}</td>
                <td className="py-2 pr-4">{key.rateLimit}/h</td>
                <td className="py-2 pr-4 text-xs text-[var(--color-muted)]">
                  {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleDateString() : '—'}
                </td>
                <td className="py-2">
                  <Button
                    label={t('revoke')}
                    severity="danger"
                    text
                    size="small"
                    loading={revokeMutation.isPending}
                    onClick={() => revokeMutation.mutate(key.id)}
                  />
                </td>
              </tr>
            ))}
            {(keys ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="text-muted-foreground py-8 text-center text-sm">
                  {t('empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}

      {/* Create API Key modal */}
      <Dialog
        visible={showCreate}
        onHide={handleCloseCreate}
        header={t('createTitle')}
        style={{ width: '480px', maxWidth: '95vw' }}
        modal
        draggable={false}
        resizable={false}
        dismissableMask
        closeOnEscape
        footer={createFooter}
      >
        <div className="flex flex-col gap-4 pt-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="api-key-name" className="text-sm font-medium">
              {t('fields.name')} <span className="text-[var(--color-danger)]">*</span>
            </label>
            <InputText
              id="api-key-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('fields.namePlaceholder')}
              autoFocus
              className="w-full"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="api-key-slugs" className="text-sm font-medium">
              {t('fields.allowedSlugs')}
            </label>
            <InputText
              id="api-key-slugs"
              value={newSlugs}
              onChange={(e) => setNewSlugs(e.target.value)}
              placeholder={t('fields.slugsPlaceholder')}
              className="w-full"
            />
            <span className="text-xs text-[var(--color-muted)]">
              {t('fields.slugsHint')}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="api-key-rate" className="text-sm font-medium">
              {t('fields.rateLimit')}
            </label>
            <InputNumber
              id="api-key-rate"
              value={newRateLimit}
              onValueChange={(e) => setNewRateLimit(e.value ?? 60)}
              min={1}
              max={10000}
              suffix={t('fields.rateLimitSuffix')}
              className="w-40"
            />
          </div>

          {createMutation.isError && (
            <p className="text-sm text-[var(--color-danger)]">
              {createMutation.error instanceof Error
                ? createMutation.error.message
                : t('createError')}
            </p>
          )}
        </div>
      </Dialog>
    </div>
  );
}
