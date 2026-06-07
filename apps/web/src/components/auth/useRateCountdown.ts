'use client';

import { useEffect, useState } from 'react';

export interface RateCountdown {
  left: number;
  label: string;
  disabled: boolean;
}

/**
 * Rate-limit countdown. When `active` flips truthy it starts ticking down from
 * `seconds`, disabling the submit button until it reaches 0. Ported from the
 * prototype (`components/form-helpers.jsx`). Login uses 45s; signup/forgot/reset
 * use 60s (Appendix A of the spec).
 */
export function useRateCountdown(active: boolean, seconds = 60): RateCountdown {
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (active) setLeft(seconds);
  }, [active, seconds]);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const mm = String(Math.floor(left / 60)).padStart(1, '0');
  const ss = String(left % 60).padStart(2, '0');
  return {
    left,
    label: left >= 60 ? `${mm}:${ss}` : `${left}s`,
    disabled: left > 0,
  };
}
