'use client';

import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { getProfile, updateProfile, changePassword, uploadProfilePhoto, deleteProfilePhoto } from '@/lib/api/user';
import { UserAvatar } from '@/components/UserAvatar';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={styles.section}>
      <h2 style={styles.h2}>{title}</h2>
      {children}
    </section>
  );
}

export function ProfileClient() {
  const queryClient = useQueryClient();
  const t = useTranslations('dashboardPages');
  const profileQuery = useQuery({ queryKey: ['profile'], queryFn: getProfile });

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Seed the editable name fields once the profile query resolves.
  useEffect(() => {
    if (profileQuery.data) {
      setFirstName(profileQuery.data.firstName ?? '');
      setLastName(profileQuery.data.lastName ?? '');
    }
  }, [profileQuery.data]);

  async function onProfileSave(e: FormEvent) {
    e.preventDefault();
    setProfileBusy(true);
    setProfileMsg(null);
    try {
      await updateProfile({ firstName: firstName || undefined, lastName: lastName || undefined });
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      setProfileMsg({ ok: true, text: t('settings.profile.saved') });
    } catch (e) {
      setProfileMsg({ ok: false, text: e instanceof ApiError ? e.code : t('settings.profile.saveFailed') });
    } finally {
      setProfileBusy(false);
    }
  }

  const PW_ERRORS: Record<string, string> = {
    wrong_current_password: t('settings.profile.pw.wrongCurrent'),
    at_least_12_chars: t('settings.profile.pw.atLeast12'),
    needs_number: t('settings.profile.pw.needsNumber'),
    needs_symbol: t('settings.profile.pw.needsSymbol'),
    invalid: t('settings.profile.pw.invalid'),
  };

  async function onPasswordChange(e: FormEvent) {
    e.preventDefault();
    if (newPw !== confirmPw) {
      setPwMsg({ ok: false, text: t('settings.profile.pw.mismatch') });
      return;
    }
    setPwBusy(true);
    setPwMsg(null);
    try {
      await changePassword({ currentPassword: currentPw, newPassword: newPw });
      setPwMsg({ ok: true, text: t('settings.profile.pw.changed') });
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'unknown';
      setPwMsg({ ok: false, text: PW_ERRORS[code] ?? t('settings.profile.pw.changeFailed', { code }) });
    } finally {
      setPwBusy(false);
    }
  }

  async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreviewUrl(URL.createObjectURL(file));
    setPhotoBusy(true);
    setPhotoMsg(null);
    try {
      const { profileImage } = await uploadProfilePhoto(file);
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      setPhotoMsg({ ok: true, text: t('settings.profile.photo.updated') });
    } catch (e) {
      setPreviewUrl(null);
      setPhotoMsg({ ok: false, text: e instanceof ApiError ? e.code : t('settings.profile.photo.uploadFailed') });
    } finally {
      setPhotoBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function onRemovePhoto() {
    setPhotoBusy(true);
    setPhotoMsg(null);
    try {
      await deleteProfilePhoto();
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      setPreviewUrl(null);
      setPhotoMsg({ ok: true, text: t('settings.profile.photo.removed') });
    } catch (e) {
      setPhotoMsg({ ok: false, text: e instanceof ApiError ? e.code : t('settings.profile.photo.removeFailed') });
    } finally {
      setPhotoBusy(false);
    }
  }

  if (profileQuery.isPending) return <p style={styles.muted}>{t('settings.profile.loading')}</p>;
  const profile = profileQuery.data!;

  return (
    <div style={styles.stack}>
      <Section title={t('settings.profile.sectionPhoto')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <UserAvatar
            user={{
              firstName: profile.firstName,
              email: profile.email ?? '',
              profileImage: previewUrl ?? profile.profileImage,
            }}
            size="lg"
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={onFileSelected}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={photoBusy}
              style={styles.primary}
            >
              {photoBusy ? t('settings.profile.photo.uploading') : t('settings.profile.photo.upload')}
            </button>
            {profile.profileImage && (
              <button
                type="button"
                onClick={onRemovePhoto}
                disabled={photoBusy}
                style={{ ...styles.primary, background: 'var(--color-danger)' }}
              >
                {t('settings.profile.photo.remove')}
              </button>
            )}
          </div>
        </div>
        {photoMsg && <p style={photoMsg.ok ? styles.ok : styles.err}>{photoMsg.text}</p>}
      </Section>

      <Section title={t('settings.profile.sectionName')}>
        <form onSubmit={onProfileSave} style={styles.form}>
          <div style={styles.row}>
            <label style={styles.label}>
              {t('settings.profile.firstName')}
              <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} style={styles.input} />
            </label>
            <label style={styles.label}>
              {t('settings.profile.lastName')}
              <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} style={styles.input} />
            </label>
          </div>
          {profileMsg && <p style={profileMsg.ok ? styles.ok : styles.err}>{profileMsg.text}</p>}
          <button type="submit" disabled={profileBusy} style={styles.primary}>
            {profileBusy ? t('settings.profile.saving') : t('settings.profile.saveChanges')}
          </button>
        </form>
      </Section>

      <Section title={t('settings.profile.sectionPassword')}>
        <form onSubmit={onPasswordChange} style={styles.form}>
          <label style={styles.label}>
            {t('settings.profile.pw.current')}
            <input type="password" required value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} autoComplete="current-password" style={styles.input} />
          </label>
          <label style={styles.label}>
            {t('settings.profile.pw.new')}
            <input type="password" required value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" style={styles.input} />
            <span style={styles.hint}>{t('settings.profile.pw.hint')}</span>
          </label>
          <label style={styles.label}>
            {t('settings.profile.pw.confirm')}
            <input type="password" required value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} autoComplete="new-password" style={styles.input} />
          </label>
          {pwMsg && <p style={pwMsg.ok ? styles.ok : styles.err}>{pwMsg.text}</p>}
          <button type="submit" disabled={pwBusy || !currentPw || !newPw} style={styles.primary}>
            {pwBusy ? t('settings.profile.pw.changing') : t('settings.profile.pw.changeBtn')}
          </button>
        </form>
      </Section>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  stack: { display: 'flex', flexDirection: 'column', gap: 24 },
  section: { padding: 20, border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', background: 'var(--color-bg)', display: 'flex', flexDirection: 'column', gap: 12 },
  h2: { margin: 0, fontSize: 17, fontWeight: 600 },
  form: { display: 'flex', flexDirection: 'column', gap: 12 },
  row: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  label: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14, color: 'var(--color-muted)' },
  input: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, color: 'var(--color-fg)', background: 'var(--color-bg)' },
  hint: { fontSize: 12, color: 'var(--color-muted)' },
  primary: { alignSelf: 'flex-start', background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  ok: { margin: 0, color: '#059669', fontSize: 13 },
  err: { margin: 0, color: 'var(--color-danger)', fontSize: 13 },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
};
