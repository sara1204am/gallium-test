// Full-page fallback — shown when navigating directly to /address-book/new (e.g. refresh, bookmark).
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ContactForm } from '@/components/address-book/ContactForm';

export default async function NewContactPage() {
  const t = await getTranslations('dashboardPages');
  return (
    <main style={{ maxWidth: 700, margin: '0 auto', padding: '24px 24px 64px' }}>
      <p style={{ margin: '0 0 16px', color: 'var(--color-muted)', fontSize: 13 }}>
        <Link href="/address-book">{t('addressBook.title')}</Link> / {t('addressBook.newContact')}
      </p>
      <h1 style={{ margin: '0 0 24px', fontSize: 22, fontWeight: 700 }}>{t('addressBook.newContact')}</h1>
      <ContactForm />
    </main>
  );
}
