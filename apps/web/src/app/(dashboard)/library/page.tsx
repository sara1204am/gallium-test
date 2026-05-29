import { Suspense } from 'react';
import { LibraryApp } from '@/components/library/LibraryApp';

export const dynamic = 'force-dynamic';

// Thin server shell. The redesigned Library renders its own sticky header
// (title + subtitle + toolbar) inside <LibraryApp>, so no page-level header
// block is rendered here. <Suspense> satisfies the `useSearchParams` boundary.
export default function LibraryPage() {
  return (
    <main style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <Suspense>
        <LibraryApp />
      </Suspense>
    </main>
  );
}
