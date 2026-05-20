// Intercepting route — renders "edit contact" as a modal when soft-navigating from /address-book/[id].
'use client';

import { use } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { ContactFormModal } from '@/components/address-book/ContactFormModal';
import { ContactForm } from '@/components/address-book/ContactForm';
import { getContact, type Contact } from '@/lib/api/address-book';

export default function EditContactModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const t = useTranslations('dashboardPages');

  const { data: contact, isLoading, error } = useQuery<Contact, Error>({
    queryKey: ['contact', id],
    queryFn: () => getContact(id),
  });

  return (
    <ContactFormModal title={t('addressBook.editContact')}>
      {({ onDirtyChange }) => (
        <>
          {error && <p style={{ color: '#dc2626', margin: 0 }}>{error.message}</p>}
          {isLoading && !error && <p style={{ color: 'var(--color-muted)' }}>{t('addressBook.loading')}</p>}
          {contact && (
            <ContactForm
              initial={contact}
              onDirtyChange={onDirtyChange}
              onSave={() => { router.back(); router.refresh(); }}
              onCancel={() => router.back()}
            />
          )}
        </>
      )}
    </ContactFormModal>
  );
}
