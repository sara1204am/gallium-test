'use client';

import type { AuthUser } from '@/lib/api/auth';

interface UserAvatarProps {
  user: Pick<AuthUser, 'firstName' | 'email' | 'profileImage'>;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  sm: 'w-7 h-7 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-16 h-16 text-lg',
} as const;

export function UserAvatar({ user, size = 'sm' }: UserAvatarProps) {
  const sizeClass = SIZE_MAP[size];
  const initials = (user.firstName ?? user.email).charAt(0).toUpperCase();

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
      className={`${sizeClass} rounded-full bg-blue-600 flex items-center justify-center text-white font-semibold shrink-0 select-none`}
    >
      {initials}
    </div>
  );
}
