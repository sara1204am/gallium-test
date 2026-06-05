'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from 'primereact/button';
import { confirmDialog } from 'primereact/confirmdialog';
import { ApiError } from '@/lib/api/client';
import { uploadProfilePhoto, deleteProfilePhoto, type UserProfile } from '@/lib/api/user';
import { UserAvatar } from '@/components/UserAvatar';
import { useToast } from '@/context/ToastContext';
import { useConnectivity } from '@/hooks/useConnectivity';
import { SettingsSection } from '../../_components/SettingsSection';

const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_BYTES = 5 * 1024 * 1024;

export function ProfilePhotoCard({ profile }: { profile: UserProfile }) {
  const t = useTranslations('dashboardPages.settings.profile');
  const toast = useToast();
  const { isOnline: online } = useConnectivity();
  const queryClient = useQueryClient();

  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Revoke the active preview object URL on unmount to avoid a memory leak.
  const pendingUrlRef = useRef<string | null>(null);
  pendingUrlRef.current = pending?.url ?? null;
  useEffect(
    () => () => {
      if (pendingUrlRef.current) URL.revokeObjectURL(pendingUrlRef.current);
    },
    [],
  );

  function clearPreview() {
    if (pending) URL.revokeObjectURL(pending.url);
    setPending(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ACCEPT.split(',').includes(file.type)) {
      toast.error(t('photo.errInvalidMime'));
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error(t('photo.errTooLarge'));
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    if (pending) URL.revokeObjectURL(pending.url);
    setPending({ file, url: URL.createObjectURL(file) });
  }

  async function onUpload() {
    if (!pending) return;
    setBusy(true);
    try {
      await uploadProfilePhoto(pending.file);
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      clearPreview();
      toast.success(t('photo.updated'));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      toast.error(
        code === 'invalid_mime'
          ? t('photo.errInvalidMime')
          : code === 'file_too_large'
            ? t('photo.errTooLarge')
            : t('photo.uploadFailed'),
      );
    } finally {
      setBusy(false);
    }
  }

  function confirmRemove() {
    confirmDialog({
      group: 'settings-confirm',
      header: t('photo.removeTitle'),
      message: t('photo.removeBody'),
      icon: 'pi pi-exclamation-triangle',
      acceptClassName: 'p-button-danger',
      accept: onRemove,
    });
  }

  async function onRemove() {
    setBusy(true);
    try {
      await deleteProfilePhoto();
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      toast.success(t('photo.removed'));
    } catch {
      toast.error(t('photo.removeFailed'));
    } finally {
      setBusy(false);
    }
  }

  const hasPhoto = !!profile.profileImage;

  return (
    <SettingsSection id="photo" title={t('sectionPhoto')} description={t('photoDesc')}>
      <div className="flex items-center gap-4">
        <UserAvatar
          user={{
            firstName: profile.firstName,
            lastName: profile.lastName,
            email: profile.email ?? '',
            profileImage: pending?.url ?? profile.profileImage,
          }}
          size="lg"
        />
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          onChange={onPick}
          className="hidden"
          aria-label={t('photo.choose')}
        />
        <div className="flex flex-col gap-2">
          {pending ? (
            <div className="flex gap-2">
              <Button
                type="button"
                label={t('photo.confirm')}
                icon="pi pi-upload"
                onClick={onUpload}
                loading={busy}
                disabled={!online || busy}
                size="small"
              />
              <Button
                type="button"
                label={t('photo.cancel')}
                onClick={clearPreview}
                disabled={busy}
                size="small"
                outlined
              />
            </div>
          ) : (
            <div className="flex gap-2">
              <Button
                type="button"
                label={hasPhoto ? t('photo.change') : t('photo.upload')}
                icon="pi pi-camera"
                onClick={() => inputRef.current?.click()}
                disabled={!online || busy}
                size="small"
                outlined
              />
              {hasPhoto && (
                <Button
                  type="button"
                  label={t('photo.remove')}
                  icon="pi pi-trash"
                  onClick={confirmRemove}
                  disabled={!online || busy}
                  size="small"
                  severity="danger"
                  text
                />
              )}
            </div>
          )}
          {!online && <span className="text-xs text-[var(--color-warning)]">{t('offline')}</span>}
        </div>
      </div>
    </SettingsSection>
  );
}
