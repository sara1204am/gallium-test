import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export default async function ReportsLayout({ children }: { children: ReactNode }) {
  const c = await cookies();
  if (!c.get('zn45_token')) redirect('/login?next=/reports');
  return <>{children}</>;
}
