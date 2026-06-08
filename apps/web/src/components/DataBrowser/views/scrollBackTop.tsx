'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '../../alerts/Icon';

// Shared "back to top" helper for scrollable views (card grid + kanban lanes).
// The table view wires its own variant inline (it shares the scroll handler with
// infinite-load). `useScrollBackTop` tracks whether a scroll container is past
// `threshold`; `BackToTop` renders the floating button.

export function useScrollBackTop(threshold = 320) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [show, setShow] = useState(false);
  const onScroll = useCallback(() => {
    const el = ref.current;
    if (el) setShow(el.scrollTop > threshold);
  }, [threshold]);
  const toTop = useCallback(() => ref.current?.scrollTo({ top: 0, behavior: 'smooth' }), []);
  return { ref, show, onScroll, toTop };
}

export function BackToTop({
  show,
  onClick,
  variant = 'panel',
}: {
  show: boolean;
  onClick: () => void;
  variant?: 'panel' | 'lane';
}) {
  const t = useTranslations('dataBrowser');
  return (
    <button
      type="button"
      className={`${variant === 'lane' ? 'g-lane-back-top' : 'g-back-top'}${show ? ' visible' : ''}`}
      onClick={onClick}
      aria-label={t('backToTop')}
      title={t('backToTop')}
    >
      <Icon name="arrowUp" />
    </button>
  );
}
