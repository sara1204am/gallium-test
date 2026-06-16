'use client';

/**
 * TreeNodeActions — popup context menu for a tree row.
 * Ports prototype offices-tree.jsx lines 302-324 / spec §7.5.
 * Wraps PrimeReact Menu in popup mode and exposes an imperative
 * `toggle(e, office)` handle so the parent row's ⋮ button can
 * open it for the correct node.
 *
 * Menu items (5):
 *  1. Edit            pi-pencil
 *  2. Add child       pi-plus-circle
 *  3. Quick-add       pi-bolt
 *  4. View detail     pi-external-link
 *     ── separator ──
 *  5. Delete          pi-trash  .p-menuitem-danger  → confirmDialog
 */

import type React from 'react';
import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { useTranslations } from 'next-intl';
import { Menu } from 'primereact/menu';
import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';
import type { OfficeRow } from '@/lib/api/office';

// Unique group so confirmDialog() targets ONLY this instance — not the other
// bare <ConfirmDialog/>s mounted app-wide (e.g. the BugReporter panel in the
// dashboard layout). Without a group every default-group ConfirmDialog opens,
// stacking two dialogs and letting a second accept re-delete the trashed office.
const OFFICE_CONFIRM_GROUP = 'offices-tree-delete';

// ─── Public handle ────────────────────────────────────────────────────────────

export interface TreeNodeActionsHandle {
  /** Open the popup menu, binding it to `office` for the duration of the
   *  interaction. `e` is the mouse event from the ⋮ button. */
  toggle: (e: React.MouseEvent, office: OfficeRow) => void;
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface TreeNodeActionsProps {
  onEdit: (id: string) => void;
  onAddChild: (id: string) => void;
  onQuickAdd: (id: string) => void;
  onViewDetail: (id: string) => void;
  onDelete: (office: OfficeRow) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export const TreeNodeActions = forwardRef<TreeNodeActionsHandle, TreeNodeActionsProps>(
  function TreeNodeActions(
    { onEdit, onAddChild, onQuickAdd, onViewDetail, onDelete },
    ref,
  ) {
    const t = useTranslations('dashboardPages.offices');
    const menuRef = useRef<Menu>(null);
    // Stores the node that was right-clicked so menu commands act on it.
    const activeNodeRef = useRef<OfficeRow | null>(null);

    // ── Imperative handle ────────────────────────────────────────────────────
    useImperativeHandle(ref, () => ({
      toggle(e, office) {
        activeNodeRef.current = office;
        menuRef.current?.toggle(e);
      },
    }));

    // ── Menu items ───────────────────────────────────────────────────────────
    const items = useMemo(
      () => [
        {
          label: t('actions.edit'),
          icon: 'pi pi-pencil',
          command: () => {
            const id = activeNodeRef.current?.id;
            if (id) onEdit(id);
          },
        },
        {
          label: t('tree.addChild'),
          icon: 'pi pi-plus-circle',
          command: () => {
            const id = activeNodeRef.current?.id;
            if (id) onAddChild(id);
          },
        },
        {
          label: t('tree.quickAdd'),
          icon: 'pi pi-bolt',
          command: () => {
            const id = activeNodeRef.current?.id;
            if (id) onQuickAdd(id);
          },
        },
        {
          label: t('tree.viewDetail'),
          icon: 'pi pi-external-link',
          command: () => {
            const id = activeNodeRef.current?.id;
            if (id) onViewDetail(id);
          },
        },
        { separator: true },
        {
          label: t('actions.delete'),
          icon: 'pi pi-trash',
          className: 'p-menuitem-danger',
          command: () => {
            const n = activeNodeRef.current;
            if (!n) return;
            confirmDialog({
              group: OFFICE_CONFIRM_GROUP,
              message: t('tree.deleteConfirm', { name: n.name ?? n.code }),
              header: t('tree.deleteHeader'),
              icon: 'pi pi-exclamation-triangle',
              acceptClassName: 'p-button-danger',
              acceptLabel: t('actions.delete'),
              rejectLabel: t('actions.cancel'),
              accept: () => onDelete(n),
            });
          },
        },
      ],
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [t, onEdit, onAddChild, onQuickAdd, onViewDetail, onDelete],
    );

    return (
      <>
        {/* Grouped ConfirmDialog — only responds to confirmDialog({ group })
            with the matching group, avoiding collisions with the app-wide
            bare <ConfirmDialog/> (e.g. BugReporter) → no duplicate dialog. */}
        <ConfirmDialog group={OFFICE_CONFIRM_GROUP} pt={{ root: { className: "g-confirm" } }} />
        <Menu ref={menuRef} model={items} popup />
      </>
    );
  },
);
