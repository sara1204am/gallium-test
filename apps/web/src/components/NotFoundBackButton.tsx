'use client';

import { useRouter } from 'next/navigation';

// Small client island for the 404 page's secondary action: a real "go back"
// using the router history, with a graceful fallback to the home/dashboard
// route when there is no history entry to return to (e.g. the 404 was the
// landing tab). Keeps `not-found.tsx` a Server Component.
export function NotFoundBackButton({ className, label }: { className?: string; label: string }) {
  const router = useRouter();

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/');
    }
  };

  return (
    <button type="button" className={className} onClick={handleBack}>
      {label}
    </button>
  );
}
