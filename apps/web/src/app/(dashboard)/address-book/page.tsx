import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { AddressBookClient } from './address-book-client';

export default async function AddressBookPage() {
  const t = await getTranslations('dashboardPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / {t('addressBook.title')}
        </p>
        <h1 style={styles.title}>{t('addressBook.title')}</h1>
        <p style={styles.caption}>{t('addressBook.caption')}</p>
      </header>
      <AddressBookClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 1024, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  caption: { margin: '8px 0 0', color: 'var(--color-muted)', fontSize: 14 },
};
