'use client';
// AssistantFab — floating action button that toggles the AI assistant panel.
// Fixed bottom-right; suppressed on the /portal/onboarding path.
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { Icon } from './ui/Icon';
import { AssistantPanel } from './AssistantPanel';

export function AssistantFab() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Suppress on the onboarding flow.
  if (pathname?.includes('/onboarding')) return null;

  return (
    <>
      {open && <AssistantPanel onClose={() => setOpen(false)} />}
      <button
        type="button"
        aria-label={open ? 'Close assistant' : 'Open AI assistant'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          zIndex: 'var(--z-toast)' as React.CSSProperties['zIndex'],
          width: 56,
          height: 56,
          borderRadius: '50%',
          background: 'var(--primary)',
          color: '#fff',
          border: 'none',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: 'var(--shadow-lg)',
          transition: 'transform 150ms, box-shadow 150ms',
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.transform = 'scale(1.05)';
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.transform = 'scale(1)';
        }}
      >
        <Icon name={open ? 'x' : 'sparkles'} size={22} color="#fff" />
      </button>
    </>
  );
}
