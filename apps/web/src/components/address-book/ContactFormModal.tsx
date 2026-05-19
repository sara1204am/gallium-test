'use client';

import { useRouter } from 'next/navigation';
import { Dialog } from 'primereact/dialog';
import type React from 'react';

interface Props {
  title: string;
  children: React.ReactNode;
}

export function ContactFormModal({ title, children }: Props) {
  const router = useRouter();

  return (
    <Dialog
      visible
      onHide={() => router.back()}
      header={title}
      style={{ width: '640px', maxWidth: '95vw' }}
      modal
      draggable={false}
      resizable={false}
      dismissableMask
    >
      {children}
    </Dialog>
  );
}
