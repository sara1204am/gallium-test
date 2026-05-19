// Full-page fallback — shown when navigating directly to /address-book/[id]/edit (e.g. refresh).
'use client';

import { use } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { getContact, type Contact } from '@/lib/api/address-book';
import { ContactForm } from '@/components/address-book/ContactForm';

export default function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('dashboardPages');

  const { data: contact, isLoading, error } = useQuery<Contact, Error>({
    queryKey: ['contact', id],
    queryFn: () => getContact(id),
  });

  if (error) return <p style={{ color: '#dc2626', padding: 24 }}>{error.message}</p>;

  return (
    <main style={{ maxWidth: 700, margin: '0 auto', padding: '24px 24px 64px' }}>
      <p style={{ margin: '0 0 16px', color: 'var(--color-muted)', fontSize: 13 }}>
        <Link href="/address-book">{t('addressBook.title')}</Link>{' / '}
        {contact ? <Link href={`/address-book/${id}`}>{contact.firstName} {contact.lastName}</Link> : id}{' / '}{t('addressBook.edit')}
      </p>
      <h1 style={{ margin: '0 0 24px', fontSize: 22, fontWeight: 700 }}>
        {contact ? t('addressBook.editContactName', { name: `${contact.firstName} ${contact.lastName}` }) : t('addressBook.editContact')}
      </h1>
      {isLoading && <p style={{ color: 'var(--color-muted)' }}>{t('addressBook.loading')}</p>}
      {contact && <ContactForm initial={contact} />}
    </main>
  );
}
