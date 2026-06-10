import { permanentRedirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/**
 * Legacy route — Languages moved into the Config tab. Kept as a permanent
 * redirect so external links and bookmarks keep working.
 */
export default function LanguagesRedirect(): never {
  permanentRedirect('/admin/translations/config');
}
