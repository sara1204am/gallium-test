# bug-reporter — In-app bug reporter widget

A floating "report a bug" widget mounted app-wide in the authenticated shell. It captures
the user's context (page URL, user agent, recent actions, console errors) plus an optional
screenshot or screen recording, walks the user through a 4-step wizard, and POSTs a
multipart report. Mounted once by `AppShell/index.tsx` via `<BugReporterMount />`.

## Architecture

- **`BugReporterMount.tsx`** — mount point; renders `<BugReporterFab />` + `<BugReporterPanel />`.
- **`BugReporterFab.tsx`** — floating PrimeReact `Button` (megaphone). Opens the panel via the
  store; hidden while the panel is open or on `/admin/bug-reports` (the admin triage screen).
- **`BugReporterPanel.tsx`** — KEYSTONE orchestrator (`'use client'`). A PrimeReact `Sidebar`
  hosting the wizard state machine (`WizardStep`): `step1` form → `step2-*` media
  (screenshot / video / duplicate) → `step3` preview → `step4` done. Owns form values,
  captured blobs, the step progress bar, draft-restore prompt, and discard-confirm flow.
- **`BugReporterHistory.tsx`** — in-panel "my recent reports" view; fetches
  `GET /api/user/bug-reports?limit=5`.
- **`steps/`** — one component per wizard pane: `Step1Form` (RHF + Zod fields),
  `Step2Media` (capture chooser), `Step2ScreenshotEditor`, `Step2VideoPreview`,
  `Step2DuplicateWarning`, `Step3Preview` (context + media review), `Step4Done`
  (submitting / success / error states).
- **`hooks/useBugReporter.ts`** — capture + submit. `captureContext()` reads
  `useEventBufferStore` (recent actions + console errors) and `me()`; `checkRecent()` hits
  `GET /api/bug-reports/recent?pageUrl=...`; `submitReport()` builds the `FormData`
  (`meta` JSON + optional `screenshot`/`video` blobs) and POSTs to
  `/api/bug-reports/submit`. Enforces a 10 MB client cap and maps `413`/`429` to typed codes.
- **`hooks/useBugReporterDraft.ts`** — debounced `localStorage` draft (`bug_reporter_draft`),
  24 h TTL, re-validated against the Zod schema on load.
- **`schemas/bug-report-form.schema.ts`** — `bugReportFormSchema` (title/description/steps/
  severity) + `DEFAULT_BUG_REPORT_FORM`; severity comes from `@ga10/shared`.
- **`bug-reporter.css`** — widget-scoped styles (`.bug-reporter-fab`, `.bug-reporter-panel`).

## Screen capture

`BugReporterPanel` uses the shared `@/hooks/useScreenCapture` hook (`getDisplayMedia` +
`MediaRecorder`) for both the screenshot and the timed screen recording. Not owned by this
module — keep capture logic there.

## Global store

`@/store/bug-reporter.store` (Zustand) holds `isOpen` + `prefill`. The FAB / topbar open it;
other features can deep-link via `setPrefillData()` to pre-fill title/description/severity.
On successful submit the panel also dispatches a `bug-reporter:submitted` window event so
list screens (e.g. `/settings/bug-reports`) can refetch.

## API endpoints

- `POST /api/bug-reports/submit` — multipart submit (`withAuth`); returns `{ id, jobId }`.
  Validates mime + size; `413` on oversize, `429` on rate limit.
- `GET /api/bug-reports/recent?pageUrl=...` — duplicate check → `{ count, lastReportId }`.
- `GET /api/user/bug-reports` — the signed-in user's reports (history view).
- (Admin triage lives under `/api/admin/bug-reports/*`, outside this widget.)

## Modal pattern

The wizard shell is a PrimeReact `Sidebar` (not a dialog). The draft-restore prompt uses the
canonical **`AppDialog`** (`@/components/ui/AppDialog`); discard uses PrimeReact `confirmDialog`.

## i18n

Namespace **`bugReporter.*`** — every component calls `useTranslations('bugReporter')`.

## Critical files

- `BugReporterPanel.tsx` — wizard orchestrator + state machine.
- `hooks/useBugReporter.ts` — context capture + multipart submit.
- `hooks/useBugReporterDraft.ts` — localStorage draft persistence.
- `schemas/bug-report-form.schema.ts` — form Zod schema + defaults.
- `@/store/bug-reporter.store` — open / prefill global store.
