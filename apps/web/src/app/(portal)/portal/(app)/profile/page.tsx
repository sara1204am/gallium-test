'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Card } from '@/components/portal/ui/Card';
import { Button } from '@/components/portal/ui/Button';
import { Skeleton } from '@/components/portal/ui/Skeleton';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { Icon } from '@/components/portal/ui/Icon';
import { usePortalProfile, type PortalProfile, type EmergencyContact } from './hooks/usePortalProfile';
import { EditProfileModal } from './components/EditProfileModal';
import { EditAddressModal } from './components/EditAddressModal';
import { EditContactsModal } from './components/EditContactsModal';

// ── Avatar (initials fallback) ────────────────────────────────────────────────

function Avatar({ firstName, lastName }: { firstName: string | null; lastName: string | null }) {
  const initials =
    ((firstName?.[0] ?? '') + (lastName?.[0] ?? '')).toUpperCase() || '?';
  return (
    <div
      style={{
        width: 72,
        height: 72,
        borderRadius: '50%',
        background: 'var(--accent)',
        color: 'var(--on-accent)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 28,
        fontWeight: 700,
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

// ── Info row ──────────────────────────────────────────────────────────────────

function InfoRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--fg-muted)' }}>
        {label}
      </span>
      <span style={{ fontSize: 15, color: value ? 'var(--fg)' : 'var(--fg-muted)' }}>
        {value ?? '—'}
      </span>
    </div>
  );
}

// ── Section header ────────────────────────────────────────────────────────────

function SectionHeader({ title, onEdit }: { title: string; onEdit: () => void }) {
  const t = useTranslations('portal.profile');
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
      <h2 className="h-sec" style={{ fontSize: 16 }}>{title}</h2>
      <Button variant="ghost" size="sm" icon="edit2" onClick={onEdit}>
        {t('edit')}
      </Button>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

type Modal = 'profile' | 'address' | 'contacts' | null;

export default function ProfilePage() {
  const t = useTranslations('portal.profile');
  const [modal, setModal] = useState<Modal>(null);
  const [localProfile, setLocalProfile] = useState<PortalProfile | null>(null);
  const [localContacts, setLocalContacts] = useState<EmergencyContact[] | null>(null);

  const { profile: fetchedProfile, isLoading, contacts: fetchedContacts, invalidate } = usePortalProfile();

  const profile = localProfile ?? fetchedProfile;
  const contacts = localContacts ?? fetchedContacts;

  function handleProfileSaved(p: PortalProfile) {
    setLocalProfile(p);
    setModal(null);
    invalidate();
  }

  function handleContactsSaved(c: EmergencyContact[]) {
    setLocalContacts(c);
    setModal(null);
  }

  if (isLoading || !profile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 720 }}>
        <Skeleton h={200} />
        <Skeleton h={160} />
        <Skeleton h={120} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 720 }}>
      {/* ── Personal info ── */}
      <Card>
        <SectionHeader title={t('personalInfo')} onEdit={() => setModal('profile')} />
        <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <Avatar firstName={profile.firstName} lastName={profile.lastName} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 16, flex: 1 }}>
            <InfoRow label="First name" value={profile.firstName} />
            <InfoRow label="Last name" value={profile.lastName} />
            <InfoRow label="Email" value={profile.email} />
            <InfoRow label="Phone" value={profile.phone} />
            <InfoRow label="Occupation" value={profile.occupation} />
            <InfoRow label="Marital status" value={profile.maritalStatusCt} />
            <InfoRow label="Education" value={profile.educationLevelCt} />
          </div>
        </div>
      </Card>

      {/* ── Address ── */}
      <Card>
        <SectionHeader title={t('address')} onEdit={() => setModal('address')} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 16 }}>
          <InfoRow label="Street" value={profile.addressStreet} />
          <InfoRow label="City" value={profile.addressCity} />
          <InfoRow label="State" value={profile.addressState} />
          <InfoRow label="Postal code" value={profile.addressPostalCode} />
          <InfoRow label="Country" value={profile.addressCountryCt} />
        </div>
      </Card>

      {/* ── Emergency contacts ── */}
      <Card>
        <SectionHeader title={t('emergencyContacts')} onEdit={() => setModal('contacts')} />
        {contacts.length === 0 ? (
          <EmptyState
            icon="users"
            title={t('noContacts')}
            action={
              <Button size="sm" variant="ghost" icon="plus" onClick={() => setModal('contacts')}>
                Add contact
              </Button>
            }
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {contacts.map((c) => (
              <div
                key={c.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '10px 0',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    background: 'var(--surface-2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon name="user" size={18} color="var(--fg-muted)" />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{c.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                    {c.relation} · {c.phone}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* ── Modals ── */}
      {modal === 'profile' && profile && (
        <EditProfileModal
          profile={profile}
          onClose={() => setModal(null)}
          onSaved={handleProfileSaved}
        />
      )}
      {modal === 'address' && profile && (
        <EditAddressModal
          profile={profile}
          onClose={() => setModal(null)}
          onSaved={handleProfileSaved}
        />
      )}
      {modal === 'contacts' && (
        <EditContactsModal
          contacts={contacts}
          onClose={() => setModal(null)}
          onSaved={handleContactsSaved}
        />
      )}
    </div>
  );
}
