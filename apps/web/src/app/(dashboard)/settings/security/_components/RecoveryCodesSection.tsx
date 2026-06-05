'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Message } from 'primereact/message';
import { InputTextarea } from 'primereact/inputtextarea';
import { confirmDialog } from 'primereact/confirmdialog';
import { generateRecoveryCodes } from '@/lib/api/passkey';
import { useToast } from '@/context/ToastContext';
import { useConnectivity } from '@/hooks/useConnectivity';
import { SettingsSection } from '../../_components/SettingsSection';
import { DARK_INPUT } from '../../_components/styles';

export function RecoveryCodesSection({
  hasExisting,
  onGenerated,
}: {
  hasExisting: boolean;
  onGenerated: () => void;
}) {
  const t = useTranslations('dashboardPages.settings.security');
  const toast = useToast();
  const { isOnline: online } = useConnectivity();

  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const canRegenerate = hasExisting || codes !== null;

  async function generate() {
    setBusy(true);
    setFallback(false);
    setCopied(false);
    try {
      const r = await generateRecoveryCodes();
      setCodes(r.codes);
      onGenerated();
      toast.success(t('generated'));
    } catch {
      toast.error(t('unknownError'));
    } finally {
      setBusy(false);
    }
  }

  function onGenerateClick() {
    if (canRegenerate) {
      confirmDialog({
        group: 'settings-confirm',
        header: t('regenerate'),
        message: t('regenConfirm'),
        icon: 'pi pi-exclamation-triangle',
        acceptClassName: 'p-button-warning',
        accept: generate,
      });
    } else {
      generate();
    }
  }

  async function copyAll() {
    if (!codes) return;
    const text = codes.join('\n');
    try {
      if (!navigator.clipboard) throw new Error('no-clipboard');
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 4000);
    } catch {
      setFallback(true);
      toast.warn(t('copyFail'));
    }
  }

  function download() {
    if (!codes) return;
    const blob = new Blob([`${codes.join('\n')}\n`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gallium-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <SettingsSection id="recovery" title={t('recoveryTitle')} description={t('recoveryCaption')}>
      {!codes && (
        <Message
          severity="info"
          // "Active" when the account already has codes on the server (they are
          // only shown once at generation); otherwise the user has none yet.
          text={hasExisting ? t('recoveryActive') : t('recoveryNone')}
          className="mb-3 w-full justify-start"
        />
      )}

      {codes ? (
        <div className="flex flex-col gap-3">
          <Message severity="warn" text={t('recoveryOnce')} className="w-full justify-start" />
          {fallback ? (
            <InputTextarea
              value={codes.join('\n')}
              readOnly
              rows={5}
              autoResize
              onFocus={(e) => e.currentTarget.select()}
              className={`w-full font-mono text-sm ${DARK_INPUT}`}
              aria-label={t('recoveryTitle')}
            />
          ) : (
            <ol className="m-0 grid grid-cols-1 gap-1.5 ps-6 font-mono text-sm text-[var(--color-fg)] sm:grid-cols-2">
              {codes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ol>
          )}
          <span aria-live="polite" className="sr-only">
            {copied ? t('copied') : ''}
          </span>
          <div className="flex flex-wrap gap-2">
            <Button
              label={copied ? t('copied') : t('copyAll')}
              icon={copied ? 'pi pi-check' : 'pi pi-copy'}
              onClick={copyAll}
              size="small"
              outlined
            />
            <Button
              label={t('download')}
              icon="pi pi-download"
              onClick={download}
              size="small"
              outlined
            />
            <Button
              label={t('regenerate')}
              icon="pi pi-refresh"
              onClick={onGenerateClick}
              loading={busy}
              disabled={!online || busy}
              size="small"
              text
            />
          </div>
        </div>
      ) : (
        <Button
          label={busy ? t('generating') : canRegenerate ? t('regenerate') : t('generate')}
          icon="pi pi-key"
          onClick={onGenerateClick}
          loading={busy}
          disabled={!online || busy}
          size="small"
        />
      )}
    </SettingsSection>
  );
}
