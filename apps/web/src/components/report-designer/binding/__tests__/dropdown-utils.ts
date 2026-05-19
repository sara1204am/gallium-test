// Report Designer (RD-2) — PrimeReact Dropdown test helper.
//
// PrimeReact's `Dropdown` renders a hidden `<select>` (role `combobox`) that
// carries `pointer-events: none`, plus a visible `.p-dropdown` root that opens
// the option overlay on click. RTL's `getByRole('combobox')` finds the hidden
// select, which `userEvent` refuses to click. This helper clicks the visible
// `.p-dropdown` root instead.
//
// Callers must use `userEvent.setup({ pointerEventsCheck: 0 })`.

import type { UserEvent } from '@testing-library/user-event';

/**
 * Open the `index`-th PrimeReact dropdown found in `container` by clicking its
 * visible root element.
 */
export async function openDropdown(
  user: UserEvent,
  container: HTMLElement,
  index = 0,
): Promise<void> {
  const dropdowns = container.querySelectorAll<HTMLElement>('.p-dropdown');
  const target = dropdowns[index];
  if (!target) {
    throw new Error(
      `openDropdown: no .p-dropdown at index ${index} (found ${dropdowns.length})`,
    );
  }
  await user.click(target);
}
