import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export default async function DmsLayout({ children }: { children: React.ReactNode }) {
  const c = await cookies();
  if (!c.get('ga10_token')) redirect('/login?next=/dms');
  return <>{children}</>;
}
