# Plan v2: Global Toast and Modal Standardization

> **Changelog v2:** integrate the pre-existing `gallium.css` (already committed to `dev`) as a prior layer; adjust the import order in `globals.css`; document the coexistence with now-orphaned `.g-toast*` / `.g-modal*` classes; add post-refactor cleanup steps; add a pre-flight step that validates the `stash@{1}` pop before starting.

## Frozen decisions

- **D1** Both skins (toast + modal AI)
- **D2** 60 PrimeReact Dialogs + 10 custom modals rewritten
- **D3** CSS skin on top of PrimeReact Toast
- **D4** Migrate ~30 local toast stacks to the global `useToast()`
- **D5** `ConfirmDialog` stays fixed (no drag/resize)
- **D6** `closable={false}` => no drag, no resize
- **D7 (new in v2)** Global toast `position` = `top-right`

## Relevant current state (from inspection)

- `apps/web/src/styles/gallium.css` (786 lines, committed to `dev`) already defines `.g-toast*` (lines 484-505) and `.g-modal*` (lines 457-473, 782-784). These serve the Alerts module and will become **orphaned** after Phase 3 - the plan flags them for post-refactor cleanup.
- `stash@{0}` (PWA Install Prompt) - unrelated to the plan. Merge separately.
- `stash@{1}` (`wip-abel-pre-merge`) - introduces `@import "../styles/gallium.css"` in `globals.css`. **Compatible** and must be popped before Phase 1.3. (Note: at the time of execution the import was already committed to `dev`, so the pop step was skipped.)
- `stash@{2}`-`@{5}` - unrelated. Do not touch.

---

## Phase 0 - Pre-flight (validation only, no code changes)

### Step 0.1 - Snapshot current state
- **Action:** `git status` and `git log --oneline -5` from repo root.
- **Success criterion:** Working tree clean except for legitimate untracked items (`.claude/worktrees/`, test PNGs).
- **If fails:** Stop - ask the user to clean up.

### Step 0.2 - Verify workspace commands
- **Action:** Read root `package.json` and confirm the scripts: `typecheck`, `lint`, `test`.
- **Success criterion:** All three exist.
- **If fails:** Ask the user before continuing.

### Step 0.3 - Verify PrimeReact exposes `message-icon` slot
- **Action:** `grep -r "messageIcon|message-icon" apps/web/node_modules/primereact/toast/`
- **Success criterion:** Configurable slot exists.

### Step 0.4 - Pop `stash@{1}` and revalidate (skipped at execution: import already in HEAD)
- See note above.

### Step 0.5 - Snapshot the new state
- **Action:** `git status` and `git diff --stat` after the pop.
- **Success criterion:** Expected changes present. `gallium.css` not modified.

---

## Phase 1 - Foundations (create primitives, no consumer changes)

### Step 1.1 - Create `toast-skin.css`
- **File:** `apps/web/src/styles/toast-skin.css` (new)
- **Content:** CSS rules that reproduce the AI Assistant skin on top of PrimeReact Toast internal selectors.
- **Success criterion:** File exists, imports nothing, exports only CSS rules. No emojis. No `.g-*` selectors.

### Step 1.2 - Create `modal-skin.css`
- **File:** `apps/web/src/styles/modal-skin.css` (new)
- **Content:** CSS rules for `.p-dialog` and `.g-confirm` skin. Drag cursor on header, resize handle styling.
- **Success criterion:** File exists, no imports.

### Step 1.3 - Register CSS files in `globals.css`
- **File:** `apps/web/src/app/globals.css` (edit)
- **Action:** Add the two new `@import` lines after `ai-assistant.css`.
- **Success criterion:** 5 `@import` lines in correct order.

### Step 1.4 - Create `AppDialog.tsx`
- **File:** `apps/web/src/components/ui/AppDialog.tsx` (new)
- **D6 logic:** `const canDrag = draggable && closable; const canResize = resizable && closable;`
- **Success criterion:** Component compiles, exports `AppDialog` as named export.

### Step 1.5 - Create `AppDialog.test.tsx`
- 3 tests: propagates children, closable=false disables drag/resize, closable=true enables.

### Step 1.6 - Create `ToastContext.test.tsx`
- 4 tests: throw outside provider, success/error/info/warn lives, undo click.

### Step 1.7 - Update `ToastContext.tsx`
- `position="top-right"`, lives 3500/3500/5000/6000, pt with skin and message icon.

### Step 1.8 - Phase 1 verification
- `pnpm -w typecheck && pnpm -w lint` -> 0 errors.

---

## Phase 2 - Shared shells

- `Library/ui/Modal.tsx` -> `AppDialog`
- `modal/RouteModal.tsx` -> `AppDialog`

---

## Phase 3 - Custom modals -> AppDialog (~10 files)

`alerts/modals.tsx`, `databrowser-ui/Modal.tsx`, `LibraryTagPickerDialog.tsx`, `AssistantSettingsModal.tsx`, `UpdateRequiredModal.tsx`, `SessionExpiredModal.tsx`, `HitlConfirmModal.tsx`, `VoiceFillConfirmModal.tsx`, `NotificationDetailModal.tsx`, `ProfilesTab.tsx`, `VoiceFillButton.tsx`.

---

## Phase 4 - PrimeReact Dialogs direct (60 files in 9 batches)

Batches 4A-4I per the original plan. Each file: `Dialog` import -> `AppDialog` import, drop `draggable={false}` / `resizable={false}` hardcoded props.

---

## Phase 5 - ConfirmDialog skin (13 mount points)

Add `pt={{ root: { className: 'g-confirm' } }}` to 13 mount points.

---

## Phase 6 - Local toasts -> useToast() (~30 files in 6 batches)

Replace `useRef<Toast>` + `ref.current?.show(...)` with `useToast()` from `@/context/ToastContext`. Delete `TranslationsToastProvider.tsx` and `useTranslationsToast.ts`.

---

## Phase 7 - AI Assistant: replace AssistantToasts with useToast()

Replace `a.addToast({...})` calls with `toast.success/error/info` from `useToast()`. Delete `AssistantToasts.tsx`.

---

## Phase 8 - DataBrowser undo toast (CSS only)

Align `toastStack` / `toast` / `toastLabel` to the AI skin in `DataBrowser/styles.ts`.

---

## Phase 9 - Documentation and AGENTS.md

- Update `components/AGENTS.md` and `context/AGENTS.md`.
- Document lives contract in `ToastContext.tsx`.

---

## Phase 10 - Final verification

- typecheck, lint, test all green.
- Residual inventory greps:
  - `from 'primereact/dialog'` -> only `AppDialog.tsx`
  - `from 'primereact/toast'` -> only `ToastContext.tsx`
  - `useRef<Toast` -> 0 results
  - `addToast|AssistantToasts` -> 0 in `ai/`
  - `draggable={false}|resizable={false}` -> 0 in src
  - `TranslationsToastProvider|useTranslationsToast` -> 0 results
- Manual smoke test in browser.
- Playwright E2E for toast appearance and modal drag/resize.

---

## Appendix: optional post-MVP steps

### Step 11.1 - Clean up dead CSS in `ai-assistant.css`
### Step 11.2 - Delete redundant `ModalShell`
### Step 11.3 - Migrate the `useConfirmDelete` hook
### Step 11.4 - Clean up orphaned CSS in `gallium.css` (`.g-modal*` blocks)
### Step 11.5 - Audit `.g-toast*` in `gallium.css`

---

## v2 vs v1 diff (summary)

1. **New Step 0.4** - `stash@{1}` pop as a mandatory pre-flight (skipped at execution).
2. **Step 1.3 adjusted** - import order in `globals.css` extended to 5 lines.
3. **Notes added in Steps 1.1 and 1.2** - explicit distinction that `toast-skin.css` and `modal-skin.css` target PrimeReact, not `.g-*`.
4. **D7** added - `position="top-right"` frozen.
5. **Step 11.4 and 11.5** added - cleanup of orphaned CSS in `gallium.css`.
