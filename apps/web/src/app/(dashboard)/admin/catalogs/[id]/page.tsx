'use client';

import { useParams } from 'next/navigation';
import { CatalogWorkbench } from '../components/CatalogWorkbench';

export default function CatalogDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <CatalogWorkbench selectedId={id} />;
}
