import type React from 'react';
import type { Button } from 'primereact/button';

/** A text prop: either a raw literal string OR an i18n key (+ optional values). */
export type ConfirmText = string | { key: string; values?: Record<string, string | number> };

/** Machine state exposed to slots (read-only). */
export type ConfirmMachineState =
  | 'idle'
  | 'confirming'
  | 'authenticating'
  | 'submitting'
  | 'success'
  | 'error';

export type ConfirmSeverity = 'danger' | 'warning' | 'info';

/** Confirmation strategy. `'auto'`: online→reauth, offline→type-name. */
export type ConfirmStrategy = 'none' | 'reauth' | 'type-name' | 'auto';

/** Context handed to the `content`/`footerExtra` render-prop slots. */
export interface ConfirmSlotCtx {
  state: ConfirmMachineState;
  submitting: boolean;
  confirmEnabled: boolean;
}

export interface ConfirmActionDialogProps {
  /** The work to run on confirm. The modal owns its loading/error lifecycle. */
  action: () => Promise<void>;
  /** Emitted on successful completion. */
  onConfirm?: () => void;
  /** Emitted if the user cancels/closes without confirming. */
  onCancel?: () => void;
  /** Emitted if `action()` throws (for logging — the modal still shows the error). */
  onError?: (error: unknown) => void;

  // ── open mode (choose ONE; see Open modes in AGENTS.md) ──
  /** CONTROLLED mode: the parent owns visibility. */
  visible?: boolean;
  /** Required in controlled mode; blocked while submitting. */
  onClose?: () => void;
  /** DECLARATIVE mode: the component self-manages `visible`. */
  trigger?: (open: () => void) => React.ReactNode;

  // ── content (each text: raw string OR i18n key) ──
  title?: ConfirmText;
  description?: ConfirmText;
  /** Alert-style callout of what the action implies. Array → bulleted list. */
  consequences?: ConfirmText | ConfirmText[];
  confirmLabel?: ConfirmText;
  cancelLabel?: ConfirmText;
  /** Rich body slot (ReactNode or render-prop). Never an HTML string. */
  content?: React.ReactNode | ((ctx: ConfirmSlotCtx) => React.ReactNode);
  /** Secondary actions next to the buttons. */
  footerExtra?: React.ReactNode | ((ctx: ConfirmSlotCtx) => React.ReactNode);

  // ── optional gating of the injected body ──
  /** Governs the confirm button from the slot (e.g. an "I understand" checkbox). */
  canConfirm?: (ctx: Omit<ConfirmSlotCtx, 'confirmEnabled'>) => boolean;

  // ── confirmation strategy ──
  confirmation?: ConfirmStrategy;
  /** Default expected text for type-name + used in copy. */
  entityName?: string;
  /** Alternative expected text if the name is long/hard. */
  confirmationText?: string;
  /** Add reauth to the ONLINE branch for 'none'/'type-name'. No-op for 'auto'/'reauth'. */
  requireReauth?: boolean;

  // ── visual ──
  severity?: ConfirmSeverity;
  size?: 'sm' | 'md' | 'lg';
  confirmButtonProps?: React.ComponentProps<typeof Button>;
  /** Optional confirm-button countdown before it becomes clickable. */
  confirmCooldownMs?: number;
}

/** Options for the imperative `useConfirmAction()` API (promise-style). */
export type ConfirmActionOptions = Omit<
  ConfirmActionDialogProps,
  'visible' | 'onClose' | 'trigger' | 'onConfirm' | 'onCancel'
>;
