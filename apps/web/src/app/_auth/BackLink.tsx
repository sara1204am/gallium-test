import Link from 'next/link';
import { Icon } from '@/components/auth';

/** "← Back to sign in" link used by the signup / forgot / reset shells. */
export function BackLink({ label, href = '/login' }: { label: string; href?: string }) {
  return (
    <Link className="back-link" href={href}>
      <Icon name="arrowLeft" size={16} /> {label}
    </Link>
  );
}
