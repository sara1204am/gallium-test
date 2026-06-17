'use client';

// Imperative confirm API. `const confirm = useConfirmAction();` then
// `if (await confirm({ action, ... })) { ... }`. Resolves true only on a
// successful action(); false on cancel/close. Never rejects — an action()
// failure is shown inside the modal (error id + Retry) and resolves once the
// user finishes or gives up. Must be used under <ConfirmActionProvider>.
import { useContext } from 'react';
import { ConfirmActionContext, type ConfirmFn } from './ConfirmActionProvider';

export function useConfirmAction(): ConfirmFn {
  const ctx = useContext(ConfirmActionContext);
  if (!ctx) {
    throw new Error('useConfirmAction must be used within <ConfirmActionProvider>');
  }
  return ctx;
}
