'use client';

import type { ReactNode } from 'react';

interface ActionBarProps {
  primary: ReactNode;
  secondary?: ReactNode;
}

export function ActionBar({ primary, secondary }: ActionBarProps) {
  return (
    <div style={{
      display: 'flex', justifyContent: 'flex-end', gap: 10,
      paddingTop: 20, marginTop: 24, borderTop: '1px solid var(--color-border)',
    }}>
      {secondary}
      {primary}
    </div>
  );
}
