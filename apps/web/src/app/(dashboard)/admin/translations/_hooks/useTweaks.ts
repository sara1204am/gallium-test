'use client';

import { useCallback, useEffect } from 'react';
import { useTweaksStore, type TweaksValues } from './useTweaksStore';

/**
 * Read a slice of the persisted tweaks values.
 * The selector re-renders only when the selected slice changes.
 */
export function useTweaks<T>(selector: (v: TweaksValues) => T): T {
  return useTweaksStore((s) => selector(s.values));
}

/**
 * Returns the full values + a typed set function.
 */
export function useTweaksSet() {
  return useTweaksStore((s) => s.set);
}

/**
 * Bootstrap effect: applies persisted tweaks to the DOM on mount.
 * Writes --tm-accent to :root and data-density to .tm-root.
 * Runs once on mount; subsequent tweaks changes are applied by the
 * set() call in useTweaksSet().
 */
export function useTweaksBootstrap() {
  const values = useTweaksStore((s) => s.values);
  const set = useTweaksStore((s) => s.set);

  useEffect(() => {
    // Apply accent
    document.documentElement.style.setProperty('--tm-accent', values.accent);
    // Keep p-primary-color in sync (PrimeReact override chain)
    document.documentElement.style.setProperty('--p-primary-color', values.accent);
    // Apply density
    document.documentElement.setAttribute('data-density', values.density);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    document.documentElement.style.setProperty('--tm-accent', values.accent);
    document.documentElement.style.setProperty('--p-primary-color', values.accent);
    document.documentElement.setAttribute('data-density', values.density);
  }, [values]);

  return { values, set };
}
