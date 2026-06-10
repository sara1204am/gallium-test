import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { DashboardClient } from './_home/components/DashboardClient';

// Edge middleware already does presence-only cookie checks; we double-check
// here in case middleware was bypassed (e.g. direct internal navigation).
// JWT signature verification still happens on every /api/auth/me call.
export default async function HomePage() {
  const cookieStore = await cookies();
  if (!cookieStore.get('ga10_token')) {
    redirect('/login');
  }
  return <DashboardClient />;
}
