import { getTranslations } from 'next-intl/server';
import { AlertListClient } from './alert-list-client';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('alerts.metaTitle') };
}

export default function AdminAlertsPage() {
  // Bounded-height flex column so the list scrolls its table body internally
  // (sticky header) while the page chrome stays fixed. The AppShell <main> is a
  // flex-1 child of a 100vh column, so height:100% resolves to a definite height.
  // The breadcrumb / title / Create-button header and all create/detail/edit
  // modals live inside <AlertListClient> (state-driven, no route navigation).
  return (
    <main style={{ padding: '24px 20px 0', height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <AlertListClient />
    </main>
  );
}
