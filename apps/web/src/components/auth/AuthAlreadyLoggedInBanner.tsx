'use client';

import type { ReactNode } from 'react';

interface AlreadyLoggedInProps {
  email: string;
  message: ReactNode;
  dashboardLabel: string;
  signOutLabel: string;
  onDashboard: () => void;
  onSignOut: () => void;
}

/** "You're already signed in as …" banner shown on Login when a session exists. */
export function AuthAlreadyLoggedInBanner({
  email,
  message,
  dashboardLabel,
  signOutLabel,
  onDashboard,
  onSignOut,
}: AlreadyLoggedInProps) {
  const initial = (email || '?').charAt(0).toUpperCase();
  return (
    <div className="ali-banner" role="status">
      <span className="ali-avatar">{initial}</span>
      <div className="ali-text">{message}</div>
      <div className="ali-actions">
        <button type="button" className="ali-btn primary" onClick={onDashboard}>
          {dashboardLabel}
        </button>
        <button type="button" className="ali-btn" onClick={onSignOut}>
          {signOutLabel}
        </button>
      </div>
    </div>
  );
}
