'use client';

import type { ReactNode } from 'react';

export interface ModalShellProps {
  onClose: () => void;
  children: ReactNode;
  width?: number;
  tall?: boolean;
}

/**
 * Translucent backdrop + centered card shell matching tm-modals.jsx lines
 * 6–14. Two-element render (backdrop + card) — the card uses position:fixed
 * so the parent doesn't need stacking context awareness.
 */
export function ModalShell({
  onClose,
  children,
  width = 560,
  tall = false,
}: ModalShellProps) {
  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(13,21,37,0.48)',
          zIndex: 150,
          backdropFilter: 'blur(3px)',
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        style={{
          position: 'fixed',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%,-50%)',
          width,
          maxWidth: 'calc(100vw - 40px)',
          maxHeight: tall ? 'calc(100vh - 40px)' : '82vh',
          background: '#fff',
          borderRadius: 14,
          zIndex: 160,
          boxShadow: '0 24px 72px rgba(0,0,0,0.22)',
          display: 'flex',
          flexDirection: 'column',
          animation: 'fadeIn 0.16s ease',
          overflow: 'hidden',
        }}
      >
        {children}
      </div>
    </>
  );
}
