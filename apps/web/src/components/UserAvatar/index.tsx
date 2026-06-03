'use client';

import type { AuthUser } from '@/lib/api/auth';

interface UserAvatarProps {
  user: Pick<AuthUser, 'firstName' | 'email' | 'profileImage'> & {
    lastName?: AuthUser['lastName'];
  };
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  sm: 'w-7 h-7 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-16 h-16 text-lg',
} as const;

// Up to two initials: first + last name when available, else the first letter
// of the first name (or the email as a last resort).
function initialsFor(user: UserAvatarProps['user']): string {
  const first = user.firstName?.trim()?.[0];
  const last = user.lastName?.trim()?.[0];
  if (first && last) return (first + last).toUpperCase();
  return (user.firstName ?? user.email).charAt(0).toUpperCase();
}

export function UserAvatar({ user, size = 'sm' }: UserAvatarProps) {
  const sizeClass = SIZE_MAP[size];
  const initials = initialsFor(user);

  if (user.profileImage) {
    return (
      <img
        src={user.profileImage}
        alt={user.firstName ?? 'User'}
        className={`${sizeClass} rounded-full object-cover shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full flex items-center justify-center font-semibold shrink-0 select-none bg-[var(--color-primary)] text-[var(--color-primary-fg)]`}
    >
      {initials}
    </div>
  );
}
