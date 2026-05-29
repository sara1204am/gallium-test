import { AddressBookClient } from './address-book-client';

export default async function AddressBookPage() {
  return (
    <main style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <AddressBookClient />
    </main>
  );
}
