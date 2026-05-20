// Intercepting route — renders "new contact" as a modal when soft-navigating from /address-book.
// Direct URL navigation falls through to /address-book/new/page.tsx.
import { getTranslations } from 'next-intl/server';
import { ContactFormModal } from '@/components/address-book/ContactFormModal';
import { ContactForm } from '@/components/address-book/ContactForm';

export default async function NewContactModal() {
  const t = await getTranslations('dashboardPages');
  return (
    <ContactFormModal title={t('addressBook.newContact')}>
      {({ onDirtyChange }) => <ContactForm onDirtyChange={onDirtyChange} />}
    </ContactFormModal>
  );
}
