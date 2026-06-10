import { Suspense } from 'react';
import { InvitedForm } from './invited-form';

export const dynamic = 'force-dynamic';

export default function SignupInvitedPage() {
  return (
    <Suspense>
      <InvitedForm />
    </Suspense>
  );
}
