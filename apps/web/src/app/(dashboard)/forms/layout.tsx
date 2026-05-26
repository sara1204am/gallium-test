import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export default async function FormsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const c = await cookies();
  if (!c.get('zn45_token')) redirect('/login?next=/forms');
  return <>{children}</>;
}
