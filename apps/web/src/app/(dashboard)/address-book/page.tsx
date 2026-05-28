import { AddressBookClient } from './address-book-client';
import { fullWidthPage } from '@/components/full-width-page';

export default async function AddressBookPage() {
  return (
    <main style={{ ...fullWidthPage }}>
      <AddressBookClient />
    </main>
  );
}
