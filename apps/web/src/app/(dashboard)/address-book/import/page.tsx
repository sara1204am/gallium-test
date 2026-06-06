'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AddressBookImportPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/admin/import?entityType=address_book&level=SINGLE');
  }, [router]);

  return null;
}
