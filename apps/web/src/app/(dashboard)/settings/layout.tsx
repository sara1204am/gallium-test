import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/get-current-user';

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  // Real auth gate: verify the session (not just cookie presence). A missing or
  // invalid session redirects to login, preserving the return path.
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login?next=/settings/profile');
  }
  // Full-width single column — sections navigate via horizontal tabs in the
  // page header (SettingsHeader). No <main> here (the AppShell owns it).
  return <div className="mx-auto w-full max-w-5xl p-6 md:p-8">{children}</div>;
}
