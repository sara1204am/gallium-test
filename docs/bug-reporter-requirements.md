# Bug Reporter — Consolidated Requirements

> **Audience:** Claude / orchestration agents tasked with implementing the Bug Reporter subsystem of Gallium.
> **Scope:** Single source of truth for the Bug Reporter redesign. Supersedes all prior code and specs for bug reporting.
> **Status:** Approved (interactive discovery completed). Ready for orchestration into implementation phases.

---

## 0. Reading guide for the orchestrator

This document is organized in three layers:

1. **Architectural ground truth** (§1): non-negotiable decisions about data model, authorization, contracts.
2. **Functional requirements** (§2–§9): REQ-BR-01 through REQ-AI-06 with acceptance criteria. Each REQ has `Goal / Scope / Acceptance / Touches`.
3. **Execution plan** (§10): the six-phase ordering with dependencies.

**Cross-cutting rules that bind every REQ:**

- The old `SupportBotPanel`, `BugMediaModal`, `AnnotationCanvas`, `useSupportBot`, and all `/api/support-bot/*` endpoints are **eliminated entirely** — zero code reused. The new Bug Reporter is a from-scratch implementation.
- The new bug report schema adds `title` and `steps` columns. Old data without these values must remain queryable with sensible defaults (title = first 80 chars of description).
- `answers` JSON column on `bug_report` is deprecated but NOT dropped — kept for historical read-only queries.
- All new admin UI must use PrimeReact components (Dialog, Sidebar, DataBrowser, Dropdown, InputText, InputTextarea, SelectButton, Chip, Chart) following existing conventions.
- Two orthogonal authorization layers: **report creation** (any authenticated user via `withAuth`) and **admin operations** (Casbin `bug-report:*` permission).
- All i18n keys use existing namespaces `bugReporter` and `adminBugReports` — extend them, never break existing keys needed for the old UI (since old UI is gone, these namespaces are replaced entirely).

---

## 0.1 Design constraints for implementing agents

### Skills — load in this order before implementing any UI component

```
1. frontend-design       (.agents/skills/frontend-design/SKILL.md)
2. tailwind-css-patterns (.agents/skills/tailwind-css-patterns/SKILL.md)
```

### PrimeReact-first rule (absolute)

Every UI element MUST use a PrimeReact component. Native HTML elements (`<div>`, `<button>`, `<input>`, `<textarea>`) are only permitted:
- Inside the annotation `<canvas>` (no PrimeReact equivalent for canvas drawing).
- As structural layout wrappers (e.g. wrapping a `Sidebar` content area) where no PrimeReact equivalent exists and the element carries no interactive semantics.

This rule is non-negotiable. When in doubt, use PrimeReact.

### Component mapping — element → PrimeReact

| UI element | PrimeReact component | Notes |
|---|---|---|
| Side panel / drawer | `Sidebar` | `position="right"` |
| Centered modal | `Dialog` | `modal dismissableMask` |
| Confirmation dialog | `ConfirmDialog` | Use `confirmDialog()` helper |
| Step indicator bar | **Custom** with Tailwind + `Tag` | Do NOT use `Steps` — see below |
| Form text input | `InputText` | With `FloatLabel` or explicit `label` |
| Form textarea | `InputTextarea` | `autoResize` optional |
| Severity / option selector | `SelectButton` | 3-option single select |
| Dropdown / select | `Dropdown` | With `optionLabel` |
| Media option cards | `Card` | Clickable, with hover state |
| Inline error / tip | `InlineMessage` | `severity="error\|info\|warn"` |
| Toast notifications | `Toast` | Singleton ref, `useRef<Toast>` |
| Loading spinner | `ProgressSpinner` | Centered in containers |
| Progress bar (export) | `ProgressBar` | `mode="indeterminate"` while queued |
| Screenshot zoom / gallery | `Galleria` | `circular={false}` |
| Video `<video>` player | Native `<video>` with PrimeReact `Button` controls | No PrimeReact video component |
| Tab panels | `TabView` + `TabPanel` | In admin detail drawer |
| Accordion / collapsible | `Panel` with `toggleable` | Technical info sections |
| History timeline | `Timeline` | Status change history |
| Comment avatar | `Avatar` | `label` prop (initials), `shape="circle"` |
| Status / priority label | `Tag` | `severity` or custom `style` |
| SLA time badge | `Tag` | Custom style per tier (green/yellow/red) |
| Chip / filter toggle | `ToggleButton` or `Chip` | Quick filters in list |
| Checkbox (bulk select) | `Checkbox` | With `checked` + `onChange` |
| Kanban drag-and-drop | DataBrowser kanban mode | Built-in, no extra library |
| Icon buttons | `Button` with `icon` + `text` | `rounded text` severity for ghost style |
| Offline warning | `Message` | `severity="warn"`, full-width |
| Quality tip (description) | `InlineMessage` | `severity="info"`, below textarea |

### Step indicator bar — custom implementation

Do NOT use PrimeReact `Steps`. Build a custom bar:

```tsx
// Pattern — 4 segments, Tailwind v4, Tag for current step label
<div className="flex items-center gap-2 px-6 py-3">
  {steps.map((step, i) => (
    <div key={step} className="flex items-center gap-2 flex-1">
      <div className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${
        i < currentStep ? 'bg-blue-500' :
        i === currentStep ? 'bg-blue-400' :
        'bg-surface-200'
      }`} />
    </div>
  ))}
  <Tag value={`${currentStep + 1} / ${steps.length}`} severity="secondary" />
</div>
```

State labels go in the `Sidebar` header, not in the bar itself.

### Design targets

| Token | Value |
|---|---|
| Panel / drawer padding | 20–24px (`px-5 py-5` or `px-6 py-6`) |
| Typography scale | 12 / 13 / 15 / 20px |
| Font weights | 400 (body) / 500 (label) / 600 (heading) |
| Color: primary action | `--p-primary-color` (PrimeReact blue) |
| Color: critical / error | `#dc2626` (red-600) |
| Color: warning / medium | `#d97706` (amber-600) |
| Color: success / resolved | `#16a34a` (green-600) |
| Color: escalated | `#7c3aed` (violet-600) |
| Color: info / hint | `#2563eb` (blue-600) |
| Transition: Sidebar slide | 300ms ease |
| Transition: step change | 200ms ease |
| Shadows: Cards | `shadow-sm` |
| Shadows: Sidebar / Dialog | `shadow-lg` |
| Borders | Prefer background contrast (`bg-surface-50`) over hard borders where possible |
| Empty states | Always: icon (`pi-*`, size 2rem, muted) + message + optional `Button` CTA |
| Iconography | PrimeIcons exclusively (`pi pi-*`) |
| Status / priority display | Always `Tag` or `Chip` — never plain text |
| Error messages | `InlineMessage` for field-level, `Message` for page/section-level, `Toast` for transient feedback |

---

## 1. Architectural ground truth

### 1.1 Data model — Prisma schema changes

#### 1.1.1 `bug_report` — modified model

Add the following columns to the existing `bug_report` model (migration `YYYYMMDDHHMMSS_bug_reporter_redesign`):

```
model bug_report {
  // EXISTING — keep all
  id            String   @id @default(uuid()) @db.VarChar(50)
  userId        String   @map("user_id") @db.VarChar(50)
  description   String   @db.Text
  severity      String   @db.VarChar(20)
  pageUrl       String?  @map("page_url") @db.Text
  userAgent     String?  @map("user_agent") @db.Text
  answers       Json
  screenshotKey String?  @map("screenshot_key") @db.Text
  recordingKey  String?  @map("recording_key") @db.Text
  recentActions Json     @map("recent_actions")
  consoleErrors Json     @default("[]") @map("console_errors")
  status        String   @default("open") @db.VarChar(20)
  priority      String?  @default("medium") @db.VarChar(20)
  duplicateOf   String?  @map("duplicate_of") @db.VarChar(50)
  embedding     Unsupported("vector(1536)")?
  createdAt     DateTime @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt     DateTime @updatedAt @map("updated_at") @db.Timestamp(0)

  // NEW columns
  title         String   @db.VarChar(255)
  steps         String?  @map("steps") @db.Text

  // Keep existing relations
  duplicateOfReport bug_report?  @relation("BugReportDuplicate", fields: [duplicateOf], references: [id], onDelete: SetNull, onUpdate: NoAction)
  duplicates        bug_report[] @relation("BugReportDuplicate")

  // NEW relations
  comments    bug_report_comment[]   @relation("BugReportComments")
  assignments bug_report_assignment[] @relation("BugReportAssignments")
  history     bug_report_history[]   @relation("BugReportHistory")

  @@index([userId, createdAt(sort: Desc)], map: "bug_report_user_idx")
  @@index([status], map: "bug_report_status_idx")
  @@index([severity], map: "bug_report_severity_idx")
  @@index([duplicateOf], map: "bug_report_duplicate_of_idx")
  @@index([priority], map: "bug_report_priority_idx")
  @@index([title], map: "bug_report_title_idx")
  @@map("bug_report")
}
```

**Migration strategy:**
- `title` is added as optional (`String?`) initially, with a data-backfill step that sets `title = LEFT(description, 255)` for all existing rows.
- `steps` is nullable (`String?`).
- After backfill, `title` is made required (`String`).
- `answers` is NOT dropped — kept for historical read.

#### 1.1.2 `bug_report_comment` — new model

```prisma
model bug_report_comment {
  id          String   @id @default(uuid()) @db.VarChar(50)
  bugReportId String   @map("bug_report_id") @db.VarChar(50)
  userId      String   @map("user_id") @db.VarChar(50)
  content     String   @db.Text
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamp(0)

  bugReport  bug_report @relation("BugReportComments", fields: [bugReportId], references: [id], onDelete: Cascade)
  user       user       @relation(fields: [userId], references: [id])

  @@index([bugReportId, createdAt(sort: Desc)], map: "bug_report_comment_report_idx")
  @@map("bug_report_comment")
}
```

#### 1.1.3 `bug_report_assignment` — new model

```prisma
model bug_report_assignment {
  id            String   @id @default(uuid()) @db.VarChar(50)
  bugReportId   String   @unique @map("bug_report_id") @db.VarChar(50)
  assigneeEmail String   @map("assignee_email") @db.VarChar(255)
  assigneeName  String?  @map("assignee_name") @db.VarChar(255)
  assignedById  String   @map("assigned_by_id") @db.VarChar(50)
  assignedAt    DateTime @default(now()) @map("assigned_at") @db.Timestamp(0)

  bugReport  bug_report @relation("BugReportAssignments", fields: [bugReportId], references: [id], onDelete: Cascade)
  assignedBy user       @relation(fields: [assignedById], references: [id])

  @@map("bug_report_assignment")
}
```

#### 1.1.4 `bug_report_history` — new model

```prisma
model bug_report_history {
  id          String   @id @default(uuid()) @db.VarChar(50)
  bugReportId String   @map("bug_report_id") @db.VarChar(50)
  userId      String   @map("user_id") @db.VarChar(50)
  fromStatus  String   @map("from_status") @db.VarChar(20)
  toStatus    String   @map("to_status") @db.VarChar(20)
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamp(0)

  bugReport  bug_report @relation("BugReportHistory", fields: [bugReportId], references: [id], onDelete: Cascade)
  user       user       @relation(fields: [userId], references: [id])

  @@index([bugReportId, createdAt(sort: Desc)], map: "bug_report_history_report_idx")
  @@map("bug_report_history")
}
```

#### 1.1.5 `bug_report_analytics_cache` — new model

```prisma
model bug_report_analytics_cache {
  id          String   @id @default(uuid()) @db.VarChar(50)
  generatedAt DateTime @default(now()) @map("generated_at") @db.Timestamp(0)
  data        Json
  expiresAt   DateTime @map("expires_at") @db.Timestamp(0)

  @@map("bug_report_analytics_cache")
}
```

### 1.2 Status contract — transitions

Updated from existing `BUG_REPORT_ALLOWED_TRANSITIONS` in `packages/shared/src/schemas/bug-report.ts`. The `escalated` status is added:

```
open         → in_progress | closed    | escalated
in_progress  → resolved    | closed    | escalated
escalated    → in_progress | closed
resolved     → closed      | open
closed       → open
```

**`escalated` semantics (current iteration — TODO):**
- Manual only: triggered by an admin clicking an "Escalate" `Button` in the detail drawer.
- Displayed as a `Tag` with `style={{ background: '#7c3aed', color: '#fff' }}` (violet-600) everywhere status is shown.
- No external integration in the current iteration (no webhook, no ticket system call).
- A `bug_report_history` row is created for the transition, same as all other status changes.
- See §12 for full escalation spec including the future adapter pattern.

Every status change MUST insert a row in `bug_report_history` with `fromStatus`, `toStatus`, `userId`, `createdAt`.

### 1.3 Priority system

Two priority fields exist:

| Field | Source | Values | Purpose |
|---|---|---|---|
| `severity` | User selection in form | `low`, `medium`, `high` | User-perceived impact |
| `priority` | AI-calculated by worker | `low`, `medium`, `high`, `critical` | System-calculated urgency |

The admin UI displays both. The list filters allow filtering on either.

### 1.4 Authorization layers

| Action | Guard | Casbin Resource |
|---|---|---|
| Create report | `withAuth` (any authenticated) | — |
| List/detail (admin) | Casbin | `bug-report:*` read |
| Change status (admin) | Casbin | `bug-report:*` write |
| Add comment (admin) | Casbin | `bug-report:*` write |
| Assign (admin) | Casbin | `bug-report:*` write |
| Export (admin) | Casbin | `bug-report:*` read |
| Analytics (admin) | Casbin | `bug-report:*` read |

Seeding: the `admin` role already has `bug-report:*` read/write via `prisma/seed.ts`. No changes needed.

---

## 2. Components eliminated

The following files are **deleted entirely** — zero code reused:

```
apps/web/src/components/SupportBot/SupportBotPanel.tsx
apps/web/src/components/SupportBot/BugMediaModal.tsx
apps/web/src/components/SupportBot/AnnotationCanvas.tsx
apps/web/src/components/support/BugReporterButton.tsx
apps/web/src/components/support/BugReporterMount.tsx
apps/web/src/hooks/useSupportBot.ts
apps/web/src/app/api/support-bot/clarify/route.ts
apps/web/src/app/api/support-bot/submit/route.ts
apps/web/src/app/(dashboard)/admin/bug-reports/bug-reports-client.tsx
apps/web/src/app/(dashboard)/admin/bug-reports/BugReportDetailModal.tsx
```

The following files are **replaced entirely** (same path, new implementation):

```
apps/web/src/hooks/useScreenCapture.ts
apps/web/src/server/services/bug-report.service.ts
apps/web/src/server/repositories/bug-report.repository.ts
apps/web/src/server/http/schemas/bug-reports.ts
apps/worker/src/jobs/bug-report-ai.job.ts
```

The following shared schema file is **updated** (extended, not replaced):

```
packages/shared/src/schemas/bug-report.ts
```

---

## 3. Bug Reporter — User Flow (REQ-BR-01 to REQ-BR-15)

### REQ-BR-01: FAB flotante discreto

**Goal:** A floating action button (FAB) that is easily accessible but does not interfere with the user experience.

**Scope:** New component `BugReporterFab.tsx` mounted in the dashboard layout (same mount point as the old `BugReporterMount.tsx`).

**Acceptance:**
- PrimeReact `Button` with `icon="pi pi-bug"` only (no text label).
- Size small (`size="small"`), severity secondary (`severity="secondary"`), rounded (`rounded`), elevated shadow.
- Fixed position: `bottom-4 right-4`, `z-50`.
- PrimeReact `Tooltip` with `tooltip="Reportar un problema"` (i18n key `bugReporter.fabTooltip`).
- `aria-label` set via i18n (`bugReporter.fabAriaLabel`).
- Hidden when current route starts with `/admin/bug-reports` (checked via `usePathname`).
- Hidden when the Bug Reporter panel is open (panel itself replaces the FAB).
- Focus ring visible on keyboard navigation (`focus-visible:ring-2`).

**Touches:**
- `apps/web/src/components/bug-reporter/BugReporterFab.tsx` (NEW)
- `apps/web/src/components/bug-reporter/BugReporterMount.tsx` (NEW — dynamic import, ssr: false)
- `apps/web/src/app/(dashboard)/layout.tsx` or equivalent (mount point)

### REQ-BR-02: Panel lateral del wizard

**Goal:** When the FAB is clicked, a side panel slides in (or a centered dialog appears) with the multi-step wizard.

**Scope:** New wizard container component.

**Acceptance:**
- PrimeReact `Sidebar` positioned on the right side, width `480px`.
- Visible transition: slides in from the right edge.
- Header shows step title + close button (× icon, `aria-label="Cerrar"`).
- Step indicator bar at the top: 4 segments showing progress (completed / current / pending) using colored bars.
- Footer with Back / Next / Submit buttons depending on step.
- Close on `Escape` key (PrimeReact default) with confirmation if form has data: "¿Descartar el reporte?" (i18n).
- Body scrolls independently if content overflows (`overflow-y-auto`).
- Click outside (dismissableMask) is disabled to prevent accidental data loss.

**Touches:**
- `apps/web/src/components/bug-reporter/BugReporterPanel.tsx` (NEW)
- `apps/web/src/components/bug-reporter/steps/` directory (NEW)

### REQ-BR-03: Step 1 — Formulario del reporte

**Goal:** Simple 4-field form with validation.

**Scope:** `steps/Step1Form.tsx` — React Hook Form + Zod.

**Fields:**

| Field | Type | Required | Max | Validation |
|---|---|---|---|---|
| `title` | `InputText` | Yes | 120 chars | Non-empty, ≤120 |
| `description` | `InputTextarea` | Yes | 5000 chars | Min 10 chars |
| `steps` | `InputTextarea` | No | 5000 chars | — |
| `severity` | `SelectButton` (3 options) | Yes | — | Must select one |

**Acceptance:**
- `SelectButton` for severity with three options: Low (🟢), Medium (🟡), High (🔴).
- Each severity option has an icon and label (i18n keys `bugReporter.severity.low` etc.).
- Title input shows a character counter (e.g., "42/120").
- Description input placeholder (i18n `bugReporter.descriptionPlaceholder`).
- Steps input placeholder with numbered hint (i18n `bugReporter.stepsPlaceholder`).
- Client-side validation before advancing to Step 2.
- Validation errors shown as PrimeReact inline messages below each field.
- Form state persisted to `localStorage` key `bug_reporter_draft` on every change (debounced 500ms).

**Touches:**
- `apps/web/src/components/bug-reporter/steps/Step1Form.tsx` (NEW)
- `apps/web/src/components/bug-reporter/schemas/bug-report-form.schema.ts` (NEW — Zod schema)

### REQ-BR-04: Step 2 — Selección de evidencia (opcional)

**Goal:** Present three options as visually distinct cards: screenshot, video, or skip.

**Scope:** `steps/Step2Media.tsx`

**Acceptance:**
- Three cards in a vertical stack, each with icon, title, description, and a "Seleccionar" button.
- Card 1: "📸 Captura de pantalla" — description: "Toma una foto de lo que ves en pantalla para mostrarnos el problema."
- Card 2: "🎥 Grabar pantalla" — description: "Graba un video corto mostrando el problema en acción."
- Card 3: "⏭️ Omitir" — description: "Enviar el reporte sin evidencia visual."
- Selecting a card transitions to the appropriate sub-step.
- "Atrás" button returns to Step 1.

**Touches:**
- `apps/web/src/components/bug-reporter/steps/Step2Media.tsx` (NEW)

### REQ-BR-05: Captura de pantalla con html2canvas

**Goal:** When user selects screenshot, capture the visible page content — the panel temporarily closes.

**Scope:** Hook-level capture + `Step2ScreenshotEditor.tsx`

**Acceptance:**
- Panel hides (closes with smooth transition, preserving state).
- `html2canvas` captures `document.body` with scale `min(devicePixelRatio, 2)`, quality 0.9.
- Loading overlay (semi-transparent, centered spinner, label "Capturando pantalla…").
- Once capture completes (≤2s expected), panel reopens at Step 2a (screenshot editor).
- Blob is stored in hook state as `screenshotBlob`.

**Touches:**
- `apps/web/src/hooks/useBugReporter.ts` (NEW — replaces useSupportBot)
- `apps/web/src/hooks/useScreenCapture.ts` (REPLACE — simplified)

### REQ-BR-06: Editor de captura (crop + anotaciones)

**Goal:** User can crop the screenshot and add annotations (rectangles, text, arrows) to highlight the relevant area.

**Scope:** `steps/Step2ScreenshotEditor.tsx` — replaces old `AnnotationCanvas`.

**Acceptance:**
- Screenshot image displayed in a container with max-height 60vh, centered.
- **Crop tool:** drag-select a rectangular region. The crop rectangle has resize handles on corners and edges. Double-click to confirm crop, or press "Recortar" button.
- **Annotation tools toolbar:**
  - Rectangle: click to activate, then drag on image to draw. Stroke color #E53E3E, fill transparent with opacity 0.1.
  - Text: click to place cursor, type text, press Enter to commit. Font 14px sans-serif, color #E53E3E.
  - Arrow: click start point, drag to end point. Stroke #E53E3E, arrowhead at end.
  - Undo: removes last annotation (icon `pi pi-undo`).
  - Clear all: removes all annotations with confirmation.
- Annotations are drawn on an HTML `<canvas>` overlay.
- Coordinates scale correctly with the display size vs. natural image size.
- "Guardar y continuar" button exports the annotated image as PNG blob (`canvas.toBlob('image/png')`) and advances to Step 2b (video) or Step 3 (if skip video was chosen).
- "Volver a tomar" button goes back to repeat the capture (REQ-BR-05).
- "Omitir" button discards screenshot and goes to Step 2b (video) or Step 3.

**Touches:**
- `apps/web/src/components/bug-reporter/steps/Step2ScreenshotEditor.tsx` (NEW)

### REQ-BR-07: Grabación de pantalla (5–30s)

**Goal:** User can record a screen video between 5s (minimum) and 30s (maximum).

**Scope:** Integrated into the panel flow via `useScreenCapture.ts`.

**Acceptance:**
- When user selects "Grabar pantalla", the panel minimizes to a floating bar:
  - Position: top-right, compact (h-12), dark background.
  - Shows: pulsing red dot, elapsed time "00:05", Stop button.
  - Stop button is disabled until `elapsedMs >= 5000` (5s minimum gate). Tooltip: "La grabación debe durar al menos 5 segundos" (i18n).
  - Close button (×) to cancel recording.
- `navigator.mediaDevices.getDisplayMedia()` is called with `{ video: { frameRate: 15 } }`.
- `MediaRecorder` with codec VP9 (`video/webm; codecs=vp9,opus`), timeslice 500ms.
- Recording auto-stops at 30s if not stopped manually.
- When stopped (manually or auto): floating bar closes, panel reopens at Step 2b (video preview).
  - Shows video `<video>` player with controls.
  - Buttons: "Usar este video" (advance to Step 3), "Volver a grabar" (retake), "Omitir" (discard and go to Step 3).
- Error handling:
  - `NotAllowedError`: show message "Permiso denegado. Puedes omitir el video o intentar de nuevo."
  - Other errors: show generic error + "Omitir video" button.

**Touches:**
- `apps/web/src/hooks/useScreenCapture.ts` (REPLACE — simplified, integrated with new panel)
- `apps/web/src/components/bug-reporter/steps/Step2VideoPreview.tsx` (NEW)

### REQ-BR-08: Auto-guardado del borrador

**Goal:** If user accidentally closes the panel, they can resume the draft.

**Scope:** Cross-cutting hook behavior.

**Acceptance:**
- On every change in Step 1 (title, description, steps, severity), the form data is saved to `localStorage` key `bug_reporter_draft` (debounced 500ms).
- On opening the panel, if a draft exists with a `savedAt` timestamp less than 24 hours old:
  - Show dialog: "Tienes un reporte sin terminar del [datetime]. ¿Deseas continuarlo?"
  - Buttons: "Continuar" (restore draft state), "Empezar de nuevo" (clear draft).
- On successful submit OR explicit "Empezar de nuevo": clear the draft from localStorage.
- The draft includes Step 1 fields only (screenshot/video blobs are NOT persisted — too large for localStorage).

**Touches:**
- `apps/web/src/components/bug-reporter/hooks/useBugReporterDraft.ts` (NEW)

### REQ-BR-09: Detección de contexto automática

**Goal:** Pre-fill context metadata to give developers more information without user effort.

**Scope:** Automatic collection when panel opens.

**Acceptance:**
- On panel open, capture silently:
  - Current URL (`window.location.href`).
  - User-Agent (`navigator.userAgent`).
  - Page breadcrumb/title (from current page heading or document.title).
  - Recent actions (last 50 events from `event-buffer.store` — `getRecent()`).
  - Console errors (last 20 from `event-buffer.store` — `getConsoleErrors()`).
- These are shown in Step 3 (preview) in a collapsible "Información técnica" section.
- No user interaction required — fully automatic.
- Failure to capture any item degrades gracefully (empty array, null, or "Unknown").

**Touches:**
- `apps/web/src/hooks/useBugReporter.ts` (NEW)

### REQ-BR-10: Limitación de duplicados del usuario

**Goal:** Prevent the same user from submitting multiple identical reports on the same page in a short time.

**Scope:** Client-side check before showing Step 3.

**Acceptance:**
- Before advancing to Step 3, the hook checks the user's own reports via `GET /api/bug-reports/recent?pageUrl={encoded}`.
- Response: `{ count: number, lastReportId: string, lastReportedAt: string }`.
- If `count >= 1` in the last 24h with the same `pageUrl`:
  - Show inline warning: "Ya reportaste un problema en esta página. ¿Es el mismo problema?" (i18n).
  - Options: "Sí, es el mismo" (discard current and show existing report ID), "No, es diferente" (continue to Step 3).
- The endpoint is best-effort: if it fails, allow the user to continue (no blocking).

**Touches:**
- `apps/web/src/app/api/bug-reports/recent/route.ts` (NEW)
- `apps/web/src/components/bug-reporter/steps/Step2DuplicateWarning.tsx` (NEW)

### REQ-BR-11: Step 3 — Preview del reporte

**Goal:** Full preview of all collected data before submission, with edit capability.

**Scope:** `steps/Step3Preview.tsx`

**Acceptance:**
- Sections displayed in order:
  1. **Title** — displayed as heading-level text.
  2. **Priority** — color-coded badge (green=yellow=red).
  3. **Description** — full text in a bordered box.
  4. **Steps to reproduce** — if provided, rendered as numbered list (split by newlines).
  5. **Evidence** — if screenshot exists: thumbnail (clickable to expand in a PrimeReact Dialog). If video exists: video duration badge. If neither: "Sin evidencia" label.
  6. **Technical info** — collapsible section (`Accordion` or `Panel`). Contains:
     - Page URL
     - User-Agent
     - Recent actions timeline (last 10, expandable to last 50)
     - Console errors (if any, with severity badges)
- **Edit button** (top right): returns to Step 1 with all form fields populated and scroll to top.
- **"Enviar reporte" button**: triggers submit (REQ-BR-13).
- **Back button**: returns to Step 2 (media selection, keeping previously captured media).

**Touches:**
- `apps/web/src/components/bug-reporter/steps/Step3Preview.tsx` (NEW)

### REQ-BR-12: Sugerencia de prioridad AI en preview

**Goal:** After user fills the form, before preview, suggest a priority based on heuristic analysis of the text.

**Scope:** `Step3Preview.tsx` — inline enhancement.

**Acceptance:**
- Simple client-side heuristic (no API call):
  - Keywords that boost to high: "crash", "error", "no funciona", "caída", "bloquea", "no carga", "pérdida de datos", "no guarda", "emergency", "urgente" (and their English equivalents).
  - Keywords that boost to low: "cosmético", "tipografía", "ortografía", "visual", "colores", "spacing", "cosmetic", "typo", "visual", "wording".
- If the heuristic suggests a different priority than user selected:
  - Show inline tip: "Según la descripción, esto podría ser de prioridad **alta**. ¿Quieres ajustarla?"
  - Buttons: "Mantener [user choice]" / "Cambiar a [suggested]".
- Heuristic runs entirely on the client. No server call.
- If both keyword sets match (neutral), no suggestion shown.

**Touches:**
- `apps/web/src/components/bug-reporter/steps/Step3Preview.tsx` (edit)

### REQ-BR-13: Submit del reporte

**Goal:** Send the complete report to the server as FormData.

**Scope:** Integrated in `useBugReporter.ts` + new endpoint.

**Acceptance:**
- Submit sends `POST /api/bug-reports/submit` with `FormData`:
  - `meta`: JSON string containing:
    - `title`, `description`, `steps`, `severity`, `pageUrl`, `userAgent`
    - `recentActions` (array)
    - `consoleErrors` (array)
  - `screenshot`: PNG blob (annotated, or original if no annotations) — optional.
  - `video`: WebM blob — optional.
- CSRF token included as `x-csrf-token` header (from `zn45_csrf` cookie).
- Maximum payload size: 10MB. If the combined payload exceeds 10MB (checked client-side before send), show error: "El archivo es demasiado grande. Máximo 10MB." (i18n).
- Loading state: panel buttons disabled, Step 4 shows spinner.
- On success: transition to Step 4 (done).
- On HTTP 413: show error message specific to payload size.
- On HTTP 429: show "Demasiados reportes. Intenta de nuevo en unos minutos." (rate limit).
- On network error: show "Error de conexión. Verifica tu internet e intenta de nuevo." with "Reintentar" button.

**Touches:**
- `apps/web/src/app/api/bug-reports/submit/route.ts` (NEW — replaces old support-bot/submit)

### REQ-BR-14: Step 4 — Confirmación

**Goal:** Show success confirmation with actions.

**Scope:** `steps/Step4Done.tsx`

**Acceptance:**
- **Sending state:** PrimeReact `ProgressSpinner` centered, with text "Enviando reporte…".
- **Success state:**
  - Large checkmark icon (animated — CSS scale + opacity transition, 300ms).
  - Title: "Reporte enviado" (i18n `bugReporter.reportSentTitle`).
  - Message: "Gracias. El equipo de desarrollo revisará tu reporte pronto." (i18n `bugReporter.reportSentMessage`).
  - Reference ID: first 8 characters of the report ID, in a monospace box. Label: "ID de referencia:".
  - Two buttons:
    - "Enviar otro reporte" (`pi pi-plus`): resets wizard to Step 1 (clears draft, keeps panel open).
    - "Cerrar" (`pi pi-times`): closes panel, returns to FAB.
- **Error state:**
  - Warning icon (⚠️).
  - Error message based on error code (see REQ-BR-13).
  - Buttons: "Reintentar" (retry submit), "Cerrar".

**Touches:**
- `apps/web/src/components/bug-reporter/steps/Step4Done.tsx` (NEW)

### REQ-BR-15: Confirmación al cerrar con datos

**Goal:** Prevent accidental loss of unsaved report.

**Scope:** `BugReporterPanel.tsx` — close handler.

**Acceptance:**
- If Step 1 form has any non-empty field, closing the panel (via × button or Escape) shows a PrimeReact `ConfirmDialog`:
  - Message: "¿Descartar el reporte? Los datos no enviados se perderán." (i18n `bugReporter.discardConfirm`).
  - Buttons: "Descartar" (danger, closes panel), "Seguir reportando" (default, stays open).
- If form is empty (all fields blank/empty), close immediately without confirmation.
- This does NOT apply when transitioning steps within the wizard — only on explicit close.

**Touches:**
- `apps/web/src/components/bug-reporter/BugReporterPanel.tsx` (edit)

---

## 4. Backend — Endpoints (REQ-BE-01 to REQ-BE-12)

### REQ-BE-01: `POST /api/bug-reports/submit`

**Goal:** Receive and persist a new bug report from any authenticated user.

**Acceptance:**
- Accepts `multipart/form-data` (FormData with `meta` JSON + optional `screenshot` and `video` files).
- Body schema (parsed from `meta` JSON):
  ```
  { title: string, description: string, steps?: string, severity: 'low'|'medium'|'high',
    pageUrl: string, userAgent: string,
    recentActions: array, consoleErrors: array }
  ```
- Validates meta with Zod (title max 120, description min 10, severity enum).
- Stores screenshot blob to MinIO S3 at path `bug-reports/{reportId}/screenshot-{timestamp}.png`.
- Stores video blob to MinIO S3 at path `bug-reports/{reportId}/recording-{timestamp}.webm`.
- Creates `bug_report` row in database with:
  - `title`, `description`, `steps` (or null), `severity`, `pageUrl`, `userAgent`, `recentActions`, `consoleErrors`.
  - `userId` extracted from JWT session (via `withAuth`).
  - `status` = `'open'`, `priority` = `null` (will be set by worker).
- Enqueues `bug-report-ai` BullMQ job with `{ bugReportId }`.
- Rate limited: max 5 requests per user per hour (Redis sliding window via `@upstash/ratelimit` or custom Lua script).
- Max file size: 10MB total (checked both via `bodyParser` limit and before FormData parse).
- Returns `{ id: string, jobId: string }` with HTTP 200.
- On validation error: HTTP 422 with `{ error: { code: 'validation_error', details: [...] } }`.
- On rate limit: HTTP 429 with `{ error: { code: 'rate_limited', retryAfter: number } }`.
- Authorization: `withAuth` (any authenticated user).

**Touches:**
- `apps/web/src/app/api/bug-reports/submit/route.ts` (NEW)
- `apps/web/src/server/http/schemas/bug-reports.ts` (edit — add submit schema)

### REQ-BE-02: `GET /api/bug-reports/recent`

**Goal:** Check if the current user has submitted reports on a given URL recently (for duplicate detection).

**Acceptance:**
- Query params: `pageUrl` (string, required), `hours` (number, optional, default 24).
- Returns: `{ count: number, lastReportId: string | null, lastReportedAt: string | null }`.
- Counts only rows where `userId` matches the requesting user, `pageUrl` matches (exact match), and `createdAt` is within the last N hours.
- This endpoint intentionally does NOT require `bug-report:*` permission — it returns data only for the requesting user's own reports.
- Authorization: `withAuth`.

**Touches:**
- `apps/web/src/app/api/bug-reports/recent/route.ts` (NEW)

### REQ-BE-03: `GET /api/admin/bug-reports`

**Goal:** Paginated, filterable list of all bug reports (admin view).

**Acceptance:**
- Same as existing endpoint — extend with filters:
  - `title` (string, partial match, case-insensitive).
  - `hasAssignment` (boolean — filter by whether the report has an assignment).
- Add `assigneeEmail` to each row in the response (joined from `bug_report_assignment`).
- Add `title` to the response.
- Authorization: Casbin `bug-report:*` read.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/route.ts` (edit)

### REQ-BE-04: `GET /api/admin/bug-reports/[id]`

**Goal:** Full detail of a single bug report (admin view).

**Acceptance:**
- Same as existing — extend to include `title`, `steps`.
- Include nested `assignments` (if any) and `history` (last 20 entries).
- Authorization: Casbin `bug-report:*` read.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/[id]/route.ts` (edit)

### REQ-BE-05: `PATCH /api/admin/bug-reports/[id]`

**Goal:** Update status with transition validation and history logging.

**Acceptance:**
- Same as existing — extend to:
  - Insert a `bug_report_history` row with `{ bugReportId, userId, fromStatus, toStatus }`.
  - If new status is `'resolved'`: enqueue notification (in-app + email to reporter).
  - Validate transitions via `BUG_REPORT_ALLOWED_TRANSITIONS` (same as existing).
- Authorization: Casbin `bug-report:*` write.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/[id]/route.ts` (edit)
- `apps/web/src/server/services/bug-report.service.ts` (edit — add history + notification)

### REQ-BE-06: `PATCH /api/admin/bug-reports/[id]/batch`

**Goal:** Bulk status update for multiple reports (bulk actions).

**Acceptance:**
- Body: `{ ids: string[], status: BugReportStatus }`.
- Validates each transition individually. If any fails, return `{ results: { [id]: 'ok' | { error: string } } }`.
- Inserts `bug_report_history` for each successful update.
- Authorization: Casbin `bug-report:*` write.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/[id]/batch/route.ts` (NEW)

### REQ-BE-07: `POST /api/admin/bug-reports/[id]/comments`

**Goal:** Add a comment to a bug report.

**Acceptance:**
- Body: `{ content: string }` (min 1 char, max 5000 chars).
- Creates `bug_report_comment` row with `{ bugReportId, userId, content }`.
- Returns the created comment `{ id, userId, content, createdAt }`.
- Authorization: Casbin `bug-report:*` write.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/[id]/comments/route.ts` (NEW)
- `apps/web/src/server/repositories/bug-report.repository.ts` (edit — add comment queries)

### REQ-BE-08: `GET /api/admin/bug-reports/[id]/comments`

**Goal:** List comments for a bug report.

**Acceptance:**
- Returns `{ comments: Array<{ id, userId, firstName, lastName, content, createdAt }> }`.
- Ordered by `createdAt ASC` (oldest first).
- Includes user name joined from `user` table (firstName + lastName).
- Authorization: Casbin `bug-report:*` read.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/[id]/comments/route.ts` (NEW)

### REQ-BE-09: `POST /api/admin/bug-reports/[id]/assign`

**Goal:** Assign a bug report to a developer by email.

**Acceptance:**
- Body: `{ assigneeEmail: string, assigneeName?: string }`.
- Creates (or updates) `bug_report_assignment` row for this report (upsert by `bugReportId` unique).
- Sends email via nodemailer to `assigneeEmail` with:
  - Subject: "[Gallium] Bug asignado: {title}" (i18n).
  - Body includes: title, description, steps, severity, page URL, and a deep link to `/admin/bug-reports?selected={id}`.
  - If screenshot exists: include presigned URL (24h TTL) to screenshot.
  - Footer: "Asignado por {assignedByFirstName} {assignedByLastName}".
- If email fails (SMTP down), still create the assignment — the admin must be informed via an in-app notification (not a blocking error).
- Returns `{ id, assigneeEmail, assigneeName, assignedAt }`.
- Authorization: Casbin `bug-report:*` write.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/[id]/assign/route.ts` (NEW)
- `apps/web/src/server/services/bug-report.service.ts` (edit — assignment + email)

### REQ-BE-10: `GET /api/admin/bug-reports/export`

**Goal:** Export the filtered bug report list as CSV or PDF.

**Acceptance:**
- Query params: same filters as list endpoint (status, severity, priority, dateFrom, dateTo, hasAssignment) + `format: 'csv' | 'pdf'`.
- **CSV mode:** Returns `text/csv` stream with columns: ID, Title, Description, Severity, Priority, Status, Page URL, Created At, Updated At, Assignee Email.
- **PDF mode:**
  - Enqueues a `bug-report-pdf` BullMQ job with `{ type: 'list', filters: {...}, requestedBy: userId }`.
  - Returns immediately with `{ jobId, status: 'queued' }`.
  - The worker generates the PDF using Puppeteer (see REQ-WRK-02).
  - Client polls `GET /api/jobs/{jobId}/status` for completion, then downloads via a presigned MinIO URL.
- Authorization: Casbin `bug-report:*` read.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/export/route.ts` (NEW)

### REQ-BE-11: `GET /api/admin/bug-reports/[id]/export`

**Goal:** Export a single bug report as PDF.

**Acceptance:**
- Enqueues a `bug-report-pdf` BullMQ job with `{ type: 'single', bugReportId: id, requestedBy: userId }`.
- Returns `{ jobId, status: 'queued' }`.
- Worker generates PDF with full detail: header (ID, date, status, priority), title, description, steps, screenshot image, video link, user info, history timeline, comments.
- Same polling/download mechanism as REQ-BE-10.
- Authorization: Casbin `bug-report:*` read.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/[id]/export/route.ts` (NEW)

### REQ-BE-12: Limitaciones técnicas de los archivos subidos

| Constraint | Value |
|---|---|
| Max total payload | 10 MB |
| Max screenshot resolution | 1920x1080 (html2canvas scale cap) |
| Max video duration | 30 seconds |
| Max video file size | 8 MB (accounting for ~2 MB overhead for metadata) |
| Allowed image format | PNG |
| Allowed video format | WebM (VP9) |
| Storage backend | MinIO S3 |
| Screenshot key pattern | `bug-reports/{reportId}/screenshot-{timestamp}.png` |
| Video key pattern | `bug-reports/{reportId}/recording-{timestamp}.webm` |
| Presigned URL TTL | 15 minutes (detail view), 24 hours (email attachments) |

---

## 5. Admin UI — Bug Manager (REQ-ADM-01 to REQ-ADM-18)

### REQ-ADM-01: Estructura de archivos

```
apps/web/src/app/(dashboard)/admin/bug-reports/
├── page.tsx                                    ← Server Component (breadcrumb, title, metadata)
├── analytics/
│   └── page.tsx                                ← Server Component wrapping BugReportAnalytics
├── _components/
│   ├── BugReportsList.tsx                      ← DataBrowser with enhanced columns and filters
│   ├── BugReportDetailDrawer.tsx                ← PrimeReact Sidebar (detailed view)
│   ├── BugReportCommentsSection.tsx             ← Comments list + add form
│   ├── BugReportAssignmentSection.tsx           ← Assignment form + current assignee
│   ├── BugReportStatusChanger.tsx               ← Dropdown with transition validation + history
│   ├── BugReportStatusHistory.tsx               ← Timeline of status changes
│   ├── BugReportExportButton.tsx                ← CSV/PDF export triggers
│   ├── BugReportBulkActions.tsx                 ← Selection checkboxes + bulk action toolbar
│   ├── BugReportAnalytics.tsx                   ← Charts + AI analysis panel
│   ├── BugReportDuplicateMerge.tsx              ← Manual duplicate dialog
│   └── BugReportSLABadge.tsx                    ← Time-open indicator (color-coded)
```

### REQ-ADM-02: BugReportsList — columnas mejoradas

**Goal:** Show more relevant columns and actionable data.

**Acceptance:**
- DataBrowser with columns:

| Column | Key | Width | Notes |
|---|---|---|---|
| Time | `createdAt` | 160px | Human-readable locale date |
| Title | `title` | fill | Truncated at 60 chars with ellipsis |
| Severity | `severity` | 100px | Color badge (green/yellow/red) |
| Priority | `priority` | 100px | Color badge (blue/yellow/orange/red) |
| Status | `status` | 120px | Chip with color per status |
| Assigned to | `assigneeEmail` | 200px | Email or "—" if unassigned |
| SLA | `createdAt` | 80px | Time-open badge (REQ-ADM-07) |

- Filters (DataBrowser filter bar):
  - Status (`SelectButton` with 4 options + "All").
  - Severity (`SelectButton` with 3 options + "All").
  - Priority (`SelectButton` with 4 options + "All").
  - Date range (from/to PrimeReact `Calendar`).
  - User ID (text input — for support team filtering).
  - Has assignment (toggle chip: "Asignado" / "Sin asignar").
  - Title search (text input, searches `title` ILIKE).
- Row click: opens `BugReportDetailDrawer`.
- Duplicate indicator: rows with `duplicateOf` set show a small purple "dup" badge before the title.
- Sorting: by `createdAt` DESC default. Allow clicking column headers for sort.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportsList.tsx` (NEW)

### REQ-ADM-03: Vista Kanban

**Goal:** Visual workflow management with drag-and-drop status changes.

**Scope:** Kanban view mode in DataBrowser.

**Acceptance:**
- DataBrowser already supports `viewModes: ['table', 'kanban']`.
- Kanban columns: Open, In Progress, Resolved, Closed.
- Each column shows a count badge (e.g., "Open (12)").
- Cards show: title (truncated), severity badge, priority badge, time-open badge (SLA).
- Dragging a card from one column to another triggers a `PATCH` status update (REQ-BE-05) with confirmation.
- Drag-and-drop is debounced and does NOT trigger on accidental small movements (threshold: 5px).
- Error toast if status update fails.
- Initial view mode can be persisted per-user via `user_browser_preset`.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportsList.tsx` (edit)

### REQ-ADM-04: BugReportDetailDrawer

**Goal:** Full detail view in a slide-in drawer (replaces the old Dialog).

**Acceptance:**
- PrimeReact `Sidebar` positioned right, width `640px`.
- Header:
  - Bug ID (first 8 chars), creation date, and the `BugReportSLABadge`.
  - Close button (×).
  - Two action buttons: "Asignar" (opens assignment section), "Exportar PDF" (triggers export).
- **Tab panel** with 3 tabs (PrimeReact `TabView` or custom tabs):
  1. **Detalle** — full report data (REQ-ADM-05).
  2. **Comentarios** — comments section (REQ-ADM-08).
  3. **Historial** — status change timeline (REQ-ADM-09).
- Sticky footer in the drawer: `BugReportStatusChanger` dropdown.
- Loading state: `ProgressSpinner` centered.
- Error state: inline error with retry.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportDetailDrawer.tsx` (NEW)

### REQ-ADM-05: Pestaña "Detalle"

**Goal:** Show all report data in a clean, readable layout.

**Acceptance:**
- Priority badge (color-coded, large) + Severity badge side by side.
- Title as a heading.
- "Description" section: full text in `white-space: pre-wrap`.
- "Steps to reproduce" section: if present, rendered as an ordered list (split by `\n`).
- "Evidence" section:
  - Screenshot: `<img>` with max-width 100%, clickable to open in PrimeReact `Galleria` for zoom.
  - Recording: `<video>` with controls, max-height 400px.
  - If neither: "No se adjuntó evidencia."
- Collapsible "Technical info" (`Accordion` panel):
  - Page URL (monospace, clickable link — opens in new tab).
  - User-Agent.
  - Recent actions timeline (last 10, expand button for all 50).
  - Console errors (severity-coded list, expandable stack traces).
- Duplicate banner: if `duplicateOf` is set, show purple info box at top: "Este reporte es duplicado de #{duplicateId}."

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportDetailDrawer.tsx` (edit)

### REQ-ADM-06: Asignación

**Goal:** Assign and view the assignee of a bug report.

**Scope:** `BugReportAssignmentSection.tsx`

**Acceptance:**
- If currently assigned: show "Asignado a {name} ({email}) el {date} por {assigner}". Button: "Reasignar".
- If unassigned: show input field for email + optional name + "Asignar" button.
- Email input validates email format on client side (simple regex).
- On assign: `POST /api/admin/bug-reports/{id}/assign` — show loading on button, disable input.
- On success: update section to show assigned state with animation.
- On error: inline error message (e.g., "No se pudo asignar. Intenta de nuevo.").
- Email is NOT required to correspond to an existing user — the system sends the email and creates the assignment regardless.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportAssignmentSection.tsx` (NEW)

### REQ-ADM-07: SLA / tiempo de respuesta

**Goal:** Visual indicator of how long a bug has been open.

**Scope:** `BugReportSLABadge.tsx`

**Acceptance:**
- Shown in both list (column) and detail (header).
- Three tiers:
  - 🟢 < 1 day: green badge with text like "3h" or "15h".
  - 🟡 1–3 days: yellow badge with text like "1d" or "2d".
  - 🔴 > 3 days: red badge with text like "5d" or "2sem".
- Tooltip on hover: "Abierto desde el {date}" with full datetime.
- Badge format: small, rounded-pill, bold text, padding 2px 8px.
- Calculation: `now() - createdAt` in days. For < 24h, show hours.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportSLABadge.tsx` (NEW)

### REQ-ADM-08: Pestaña "Comentarios"

**Goal:** Team discussion on a bug report.

**Scope:** `BugReportCommentsSection.tsx`

**Acceptance:**
- List of comments in chronological order (oldest to newest).
- Each comment shows: avatar placeholder (first letter of user name, colored circle), user name, datetime, content text.
- Empty state: "No hay comentarios. Sé el primero en comentar." (i18n `adminBugReports.comments.empty`).
- Add comment form at the bottom:
  - PrimeReact `InputTextarea` with rows=3, placeholder "Escribe un comentario…".
  - "Enviar" button (disabled when text is empty).
  - On submit: `POST /api/admin/bug-reports/{id}/comments`.
  - On success: prepend new comment to the bottom (optimistic update via TanStack Query or local state) and clear textarea.
  - Max comment length: 5000 chars — show character counter.
- Loading: `ProgressSpinner` for initial load, button spinner on submit.
- Error: inline error message.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportCommentsSection.tsx` (NEW)

### REQ-ADM-09: Pestaña "Historial"

**Goal:** Audit trail of all status changes.

**Scope:** `BugReportStatusHistory.tsx`

**Acceptance:**
- Vertical timeline layout (CSS-only, no library).
- Each entry shows: user avatar, user name, "Cambió estado de **{from}** a **{to}**", timestamp.
- Color-coded status labels matching the status colors.
- Empty state: "Sin cambios de estado." (shouldn't happen since creation sets status 'open').
- Ordered by `createdAt DESC` (newest first).
- `fromStatus` for the first entry (creation) shows as "—" (dash).
- Only the last 50 entries are fetched.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportStatusHistory.tsx` (NEW)

### REQ-ADM-10: BugReportStatusChanger

**Goal:** Change status with validation and history logging.

**Scope:** Shared component used in drawer footer.

**Acceptance:**
- PrimeReact `Dropdown` showing current status.
- Dropdown options filtered to valid transitions only (from `BUG_REPORT_ALLOWED_TRANSITIONS`).
- Label before dropdown: "Estado:".
- On change: show PrimeReact `ConfirmDialog`: "¿Cambiar estado de {current} a {new}?" — "Sí, cambiar" / "Cancelar".
- On confirm: `PATCH /api/admin/bug-reports/{id}` with `{ status: newStatus }`.
- Loading state: dropdown disabled, spinner overlay on drawer header.
- On success: update local state, show success toast "Estado actualizado a {newStatus}" (i18n `adminBugReports.toast.statusUpdated`).
- On error: show error toast, revert dropdown to previous value.
- Transition-disabled options are rendered but grayed out with cursor-not-allowed and a tooltip explaining why (e.g., "No se puede cambiar de 'open' a 'resolved' directamente").

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportStatusChanger.tsx` (NEW)

### REQ-ADM-11: Bulk actions

**Goal:** Perform operations on multiple selected reports.

**Scope:** `BugReportBulkActions.tsx`

**Acceptance:**
- Checkbox column in table view (first column, select-all in header).
- When ≥1 row selected, a floating action bar appears above the table (sticky):
  - Count badge: "3 seleccionados".
  - Action buttons:
    - "Cambiar estado" (opens a dropdown to pick status, then bulk `PATCH` via REQ-BE-06).
    - "Asignar a" (same email input + button, applies to all selected).
    - "Exportar selección" (CSV or PDF with only selected IDs).
  - Cancel button (deselect all).
- On bulk status change: show progress dialog with per-result status.
- On bulk assign: show confirmation dialog with count + email input, then single API call with `{ ids, assigneeEmail }`.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportBulkActions.tsx` (NEW)

### REQ-ADM-12: Filtro rápido "Sin asignar"

**Goal:** One-click filter to see all unassigned bug reports.

**Scope:** `BugReportsList.tsx` — filter bar.

**Acceptance:**
- Chip/toggle button next to other filters: `Sin asignar` (icon `pi pi-user-minus`).
- When active: sets `hasAssignment=false` filter.
- When inactive: removes the filter.
- Always visible in the filter bar.
- Color: outlined when inactive, filled when active.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportsList.tsx` (edit)

### REQ-ADM-13: Merge de duplicados manual

**Goal:** Admin can manually mark a report as duplicate of another.

**Scope:** `BugReportDuplicateMerge.tsx`

**Acceptance:**
- Button in detail drawer header: "Marcar como duplicado" (icon `pi pi-copy`, visible only if `duplicateOf` is null).
- Opens a dialog with:
  - Instruction: "Ingresa el ID del reporte principal:".
  - Input field for the target report ID (full UUID or first 8 chars).
  - "Buscar" button — calls `GET /api/admin/bug-reports?search={query}` (searches by title and ID).
  - Results list (click to select), or "No se encontraron reportes".
  - Selected report summary display (ID, title, date).
  - Confirm: "Marcar como duplicado" button.
- On confirm: `PATCH /api/admin/bug-reports/{id}` with `{ duplicateOf: targetId }`.
- After marking, the drawer shows the duplicate banner (REQ-ADM-05).
- An "Unmark duplicate" button appears when `duplicateOf` is set.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportDuplicateMerge.tsx` (NEW)

### REQ-ADM-14: Export CSV

**Goal:** Download the current filtered list as a CSV file.

**Scope:** DataBrowser export integration.

**Acceptance:**
- Button "Exportar CSV" in the toolbar above the list.
- Uses DataBrowser's built-in CSV export functionality (already exists in the component).
- Columns exported: ID, Title, Description, Severity, Priority, Status, Page URL, Created At, Updated At, Assignee Email, User ID.
- Filename: `bug-reports-{YYYY-MM-DD}.csv`.
- Respects current filters and sort.
- If rows are selected (bulk mode), export only selected rows.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportsList.tsx` (edit)

### REQ-ADM-15: Export PDF (individual y lista)

**Goal:** Download a professionally formatted PDF of one or many bug reports.

**Scope:** `BugReportExportButton.tsx` + worker job (REQ-WRK-02).

**Acceptance:**
- Two export buttons in the drawer header:
  - **Individual:** "Exportar PDF" → triggers REQ-BE-11. Shows toast "Generando PDF…" with a progress indicator. Polls for completion. When ready, downloads the file.
  - **Lista:** "Exportar PDF" in the list toolbar → triggers REQ-BE-10 with current filters.
- PDF generation is async (worker). The UI shows:
  1. "Generando PDF…" (toast or inline, with spinner).
  2. "PDF listo" (toast with "Descargar" button that opens the presigned URL).
  3. If generation fails: toast with error + "Reintentar" button.
- The download link expires after 1 hour.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportExportButton.tsx` (NEW)

### REQ-ADM-16: Notificación de estado propio del usuario

**Goal:** The reporter user can see the status of their own reports.

**Scope:** Section in `/settings` or a new `/my-reports` route.

**Acceptance:**
- Accessible from the user avatar menu or a link in the dashboard sidebar (if it fits the existing nav structure).
- Shows a simple table: Title, Date, Status, Priority (colored badges).
- Rows ordered by `createdAt DESC`.
- Click row to expand inline: show full description, steps, screenshot thumbnail (if any).
- API endpoint used: `GET /api/user/bug-reports` — returns only the current user's reports.
- No edit capability — read-only.
- Authorization: `withAuth`.

**Touches:**
- `apps/web/src/app/api/user/bug-reports/route.ts` (NEW)
- `apps/web/src/app/(dashboard)/settings/bug-reports/page.tsx` or similar (NEW)

### REQ-ADM-17: Bug desde el audit log

**Goal:** Allow admins to create a bug report from an audit log entry.

**Scope:** `/admin/audit` — button per log entry.

**Acceptance:**
- In `/admin/audit`, each audit log entry row gets an additional icon button: "Reportar bug" (icon `pi pi-bug`, small, text-color muted).
- Clicking the button opens the Bug Reporter panel (REQ-BR-02) with pre-filled fields:
  - `title` = "Error en [audit action]".
  - `steps` = automatically populated with the audit entry details.
  - `pageUrl` = URL from audit context (if available).
- The panel is the same `BugReporterPanel` component — the pre-fill data is passed via a Zustand store or URL state.
- No backend changes required — just a frontend integration.

**Touches:**
- `apps/web/src/app/(dashboard)/admin/audit/audit-client.tsx` (edit — add button)
- `apps/web/src/store/bug-reporter.store.ts` (NEW — small Zustand store for pre-fill)

### REQ-ADM-18: Accesibilidad del Bug Reporter

**Goal:** Ensure the entire bug reporting flow is accessible.

**Acceptance:**
- FAB has `aria-label` (i18n key).
- All form inputs have associated `<label>` elements (not just placeholders).
- Error messages use `aria-live="polite"`.
- Panel/Sidebar has `role="dialog"` and `aria-modal="true"`.
- Focus trap within the panel when open (PrimeReact Sidebar default).
- Close with `Escape` key (with confirmation if data present).
- Step indicator is screen-reader friendly (`aria-label="Paso X de 4"`).
- All icon-only buttons have `aria-label`.
- Color-coded elements (priority, severity, status) also include text labels (not color-only).
- Keyboard navigable annotation tools (Tab through tools, Enter/Space to activate, arrow keys to move).
- Canvas annotation tool has accessible fallback text description.
- Tested with axe-core or similar. No critical violations.

**Touches:**
- All new components

---

## 6. Notificaciones (REQ-NOT-01 to REQ-NOT-05)

### REQ-NOT-01: Notificar al resolver — in-app

**Goal:** When a bug report is marked as `resolved`, notify the reporter via the in-app notification system.

**Acceptance:**
- On status change to `resolved` (via REQ-BE-05), create a `notification` row:
  - `userId` = reporter's user ID (`bug_report.userId`).
  - `title` (i18n): "Tu reporte de bug ha sido resuelto".
  - `body` (i18n): "El reporte '{title}' fue marcado como resuelto."
  - `link` = `/settings/bug-reports/{id}` (deep link to the user's report view).
- Notification is sent via WebSocket to the reporter if online (uses existing `notification` model + WebSocket system).
- If the reporter is not online, the notification is stored and delivered on next connection.

**Touches:**
- `apps/web/src/server/services/notifications/resolved-bug-notification.ts` (NEW)
- `apps/web/src/server/services/bug-report.service.ts` (edit — call notification)

### REQ-NOT-02: Notificar al resolver — email

**Goal:** Also send an email to the reporter when the bug is resolved.

**Acceptance:**
- Email sent via nodemailer to `reporter.email` (from `user` table).
- Subject: "[Gallium] Bug resuelto: {title}" (i18n template).
- Body:
  - Greeting: "Hola {firstName},".
  - Message: "El reporte que enviaste '{title}' ha sido marcado como resuelto."
  - Summary: title, description, date reported.
  - Admin note: if the resolver added a comment at resolution time, include it.
  - Closing: "Gracias por ayudarnos a mejorar Gallium."
- If SMTP is not configured, log a warning and omit the email (the in-app notification is still sent).

**Touches:**
- `apps/web/src/server/mailer/templates/bug-resolved.ts` (NEW)
- `apps/web/src/server/services/bug-report.service.ts` (edit)

### REQ-NOT-03: Notificación al asignar

**Goal:** When a bug is assigned, email the assignee.

**Acceptance:**
- Email via nodemailer (REQ-BE-09).
- Subject: "[Gallium] Bug asignado: {title}".
- Body includes: title, description, steps (if any), severity, page URL.
  - Screenshot/image: include presigned URL (24h TTL) if screenshot exists.
  - Link to bug in admin: deep link to `/admin/bug-reports?selected={id}`.
- Footer: "Asignado por {firstName} {lastName}".
- If SMTP is not configured, log warning but still create the assignment record.
- Does NOT send in-app notification (assignee is likely not logged into Gallium).

**Touches:**
- `apps/web/src/server/mailer/templates/bug-assigned.ts` (NEW)
- `apps/web/src/server/services/bug-report.service.ts` (edit)

### REQ-NOT-04: Trend alert automático

**Goal:** Automatically alert admins if 3+ bugs are reported on the same route in 24h.

**Scope:** Worker job or inline trigger on submit.

**Acceptance:**
- After each successful bug report submission, check:
  - How many reports with the same `pageUrl` (extracted pathname) exist in the last 24h.
- If count >= 3 (configurable threshold, default 3):
  - Create an `alert` row (using existing alert system):
    - `type: 'bug_trend'`.
    - `title: "Alerta de tendencia: {path}"`.
    - `body: "Se han reportado {count} bugs en {path} en las últimas 24 horas."`.
    - Severity: `'medium'` (or `'high'` if count >= 5).
  - The alert system handles fan-out to `alert_user` for all admin users.
- This check runs in the worker (`bug-report-ai.job.ts`) to avoid slowing down the submit endpoint.
- Do NOT alert if all reports are marked as duplicates of each other.

**Touches:**
- `apps/worker/src/jobs/bug-report-ai.job.ts` (edit — add trend check)

### REQ-NOT-05: Resumen semanal automático

**Goal:** Weekly email digest of bug report statistics to the admin team.

**Scope:** New scheduled job in worker (`toad-scheduler`).

**Acceptance:**
- Cron: every Monday at 09:00 AM (configurable via env `BUG_REPORT_DIGEST_CRON`).
- Query:
  - Total opened this week.
  - Total resolved this week.
  - Currently open (total).
  - Top 3 most-reported routes this week.
  - Distribution by severity (low/medium/high counts).
- Generate email body as a simple HTML table.
- Send to: all users with `admin` role (or a configurable email list via env `BUG_REPORT_DIGEST_EMAILS`).
- Subject: "[Gallium] Resumen semanal de bugs — semana {ISO week}".
- If recipient list is empty, skip with info log.
- If SMTP is not configured, skip with warning log.

**Touches:**
- `apps/worker/src/scheduler/bug-report-digest.scheduler.ts` (NEW)
- `apps/worker/src/jobs/bug-report-digest.job.ts` (NEW)

---

## 7. Analytics & AI (REQ-AI-01 to REQ-AI-06)

### REQ-AI-01: BugReportAnalytics — dashboard de análisis

**Goal:** Provide a visual analytics dashboard for bug report data.

**Scope:** `BugReportAnalytics.tsx` at route `/admin/bug-reports/analytics`.

**Acceptance:**
- Grid layout with cards:
  - **KPI row** (4 cards in a row):
    - Total reportes (icon `pi pi-fw pi-list`).
    - Abiertos (icon `pi pi-fw pi-exclamation-circle`, color red).
    - En progreso (icon `pi pi-fw pi-spinner`, color yellow).
    - Resueltos esta semana (icon `pi pi-fw pi-check-circle`, color green).
  - **Distribution by priority** — donut chart (PrimeChart `Chart` type 'doughnut'): low, medium, high, critical.
  - **Distribution by status** — donut chart: open, in_progress, resolved, closed.
  - **Trend over time** — line chart (`Chart` type 'line'): bugs per week for the last 12 weeks.
  - **Top pages/routes** — horizontal bar chart (`Chart` type 'bar'): top 10 most-reported page URLs.
  - **AI Analysis** — panel with markdown-rendered analysis text (REQ-AI-02).
- All charts use PrimeReact `Chart` component (Chart.js wrapper).
- Date range filter at the top: "Últimos 7 días" | "Últimos 30 días" | "Últimos 90 días" | "Personalizado".
- Loading state: skeleton placeholders for each chart.
- Error state: inline error per card, retry button.
- Empty state: "No hay suficientes datos para mostrar análisis."

**Touches:**
- `apps/web/src/app/(dashboard)/admin/bug-reports/analytics/page.tsx` (NEW)
- `apps/web/src/app/(dashboard)/admin/bug-reports/_components/BugReportAnalytics.tsx` (NEW)

### REQ-AI-02: AI Analysis on-demand

**Goal:** Generate an AI-powered analysis of bug report patterns, trends, and recommendations.

**Acceptance:**
- Section within the analytics page: "AI Analysis" panel.
- Button: "📊 Generar análisis de patrones" — disabled if a cached analysis exists that is < 4 hours old.
  - If cached: show "Último análisis: {datetime}" and "Regenerar" button.
- On click:
  1. `POST /api/admin/bug-reports/analytics/generate` → returns `{ jobId }`.
  2. UI shows progress: "Analizando {n} reportes…" with spinner (polls `GET /api/jobs/{jobId}/status` every 3s).
  3. When done: fetches the result from `GET /api/admin/bug-reports/analytics`.
  4. Renders the result as formatted markdown in a scrollable container.
- The result content (from API):
  ```json
  {
    "generatedAt": "ISO datetime",
    "totalReports": 123,
    "analysisPeriod": "2024-01-01 to 2024-03-31",
    "patterns": [
      { "pattern": "Form submission errors", "count": 15, "suggestion": "Check the form validation middleware" },
      ...
    ],
    "criticalAreas": ["/api/forms/submit", "/beneficiaries/create"],
    "recommendations": [
      "Prioritize fixing form submission errors — they account for 30% of all reports.",
      ...
    ],
    "summary": "There has been a 40% increase in bugs related to..."
  }
  ```
- If AI call fails: show "No se pudo generar el análisis. Intenta de nuevo más tarde." with retry button.
- Authorization: Casbin `bug-report:*` read.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/analytics/generate/route.ts` (NEW)
- `apps/web/src/app/api/admin/bug-reports/analytics/route.ts` (NEW)
- `apps/worker/src/jobs/bug-report-analytics.job.ts` (NEW)

### REQ-AI-03: Agrupación de bugs por componente/feature

**Goal:** Infer which feature/module each bug relates to, for better trend analysis.

**Scope:** Worker AI job (part of `bug-report-ai.job.ts`).

**Acceptance:**
- After processing a bug report, the worker classifies it into a feature area:
  - Rules (heuristic, no external API call):
    - If `pageUrl` contains `/forms` → feature = `Forms`.
    - If `pageUrl` contains `/dms` or `/documents` → feature = `DMS`.
    - If `pageUrl` contains `/beneficiaries` or `/portal` → feature = `Beneficiaries`.
    - If `pageUrl` contains `/library` or `/resources` → feature = `Library`.
    - If `pageUrl` contains `/admin` → feature = `Admin Panel`.
    - If `pageUrl` contains `/ai` → feature = `AI`.
    - If `pageUrl` contains `/reports` → feature = `Reports`.
    - Default: `General`.
  - The feature name is stored in a new column or computed on-the-fly.
  - Since we cannot add columns without migration, store as a computed field in analytics time only — not persisted.

**Implementation note for v1:** The feature is NOT stored in the database. It is computed on-the-fly in the analytics query layer. A future iteration may persist it if needed for performance.

**Touches:**
- `apps/worker/src/jobs/bug-report-ai.job.ts` (edit — classification logic)
- `apps/web/src/server/repositories/bug-report.repository.ts` (edit — feature grouping in analytics query)

### REQ-AI-04: Sugerencia de prioridad mejorada (AI worker)

**Goal:** The existing AI priority calculation is enhanced with additional signals.

**Acceptance:**
- Keep the existing formula: `severity weight + route 5xx rate boost + recurrence boost`.
- Add signal 4: **User role boost** — if the reporter is an admin user, boost by +1 (admins are more likely to report critical issues accurately).
- Add signal 5: **Time-of-day boost** — if the report is submitted during non-business hours (20:00–08:00), boost by +0.5 (when systems fail after-hours, it's often more critical).
- Score mapping remains: ≤1 → low, 2 → medium, 3 → high, ≥4 → critical.
- All additions are documented in the `scoreToPriority` function.

**Touches:**
- `apps/worker/src/jobs/bug-report-ai.job.ts` (edit)

### REQ-AI-05: Deduplication AI mejorado

**Goal:** Improve the existing pgvector dedup to consider title + description together.

**Acceptance:**
- Current: embeds `description` only.
- Change: embed `title + "\n" + description` for better similarity matching.
- Cosine similarity threshold remains 0.90.
- The old embedding on existing rows is NOT re-computed — only new reports use the combined string.
- If the report is marked as duplicate, set:
  - `duplicateOf = targetId`
  - `status = 'closed'`
  - No notification sent (duplicates are auto-closed silently).

**Touches:**
- `apps/worker/src/jobs/bug-report-ai.job.ts` (edit)

### REQ-AI-06: Cache de analytics

**Goal:** Avoid re-computing analytics data on every page load.

**Scope:** `bug_report_analytics_cache` model (REQ-1.1.5).

**Acceptance:**
- `GET /api/admin/bug-reports/analytics` checks:
  1. Look for a cached row in `bug_report_analytics_cache` where `expiresAt > now()`.
  2. If found: return cached JSON data directly.
  3. If not found: compute from database (aggregate queries), store in cache with `expiresAt = now() + 4 hours`, return data.
- Cache is invalidated and regenerated on `POST .../analytics/generate` (forced re-analysis).
- Cache contains pre-computed counts, chart data, and the AI analysis text (if available).
- Cache schema (`data` JSON): `{ kpis: {...}, byPriority: [...], byStatus: [...], trend: [...], byRoute: [...], aiAnalysis: string | null }`.

**Touches:**
- `apps/web/src/app/api/admin/bug-reports/analytics/route.ts` (edit)

---

## 8. Worker Jobs (REQ-WRK-01 to REQ-WRK-04)

### REQ-WRK-01: `bug-report-ai.job.ts` — mejorado

**Goal:** Enhanced version of the existing AI worker job with new signals and combined embedding.

**Changes from current:**
- Embed `title + "\n" + description` instead of `description` alone.
- Remove all references to "clarify" (deleted feature).
- Add user role boost (REQ-AI-04).
- Add time-of-day boost (REQ-AI-04).
- Add trend alert check after processing (REQ-NOT-04).
- Add feature classification (REQ-AI-03) — stored in a side channel (not in DB) for analytics.

**Queue:** `bug-report-ai` (same as current). Concurrency: 2.

**Touches:**
- `apps/worker/src/jobs/bug-report-ai.job.ts` (REPLACE)

### REQ-WRK-02: `bug-report-pdf.job.ts`

**Goal:** Generate a PDF export of bug reports using Puppeteer/Chromium.

**Acceptance:**
- Listens on BullMQ queue `bug-report-pdf`.
- Job data: `{ type: 'single' | 'list', bugReportId?: string, filters?: object, requestedBy: string }`.
- Renders an internal HTML template:
  - **Single:** Full detail page with all report sections, screenshot embedded (base64 or fetched from MinIO), comments, history.
  - **List:** Table with all columns plus summary KPIs at the top.
- Uses Puppeteer (or equivalent) to render the HTML to PDF.
- PDF options: A4, margins 15mm, print background colors, landscape for list.
- Uploads PDF to MinIO at `bug-reports/exports/{type}-{timestamp}-{requestedBy}.pdf`.
- Updates the job's return value with `{ url: presignedUrl, expiresAt: ISO }` (1 hour TTL).
- Failure: job fails with error logged. No retry (too long to keep retrying — the user can click again).

**Touches:**
- `apps/worker/src/jobs/bug-report-pdf.job.ts` (NEW)
- `apps/worker/src/templates/bug-report-single.html` (NEW)
- `apps/worker/src/templates/bug-report-list.html` (NEW)

### REQ-WRK-03: `bug-report-analytics.job.ts`

**Goal:** Generate AI-powered analysis of bug report patterns.

**Acceptance:**
- Listens on BullMQ queue `bug-report-analytics`.
- Job data: `{ dateRange: { from: string, to: string }, requestedBy: string }`.
- For each report in the date range:
  - Fetch title + description.
  - Aggregate by page URL pathname → count.
  - Aggregate by severity → count.
  - Aggregate by status → count.
  - Aggregate by week → count (trend).
- Build a structured prompt for OpenAI (gpt-4o-mini or equivalent) with the aggregated data:
  ```
  You are analyzing bug reports for a web application called Gallium.
  Here are {N} bug reports from {dateFrom} to {dateTo}:
  
  DISTRIBUTION:
  - By severity: low={}, medium={}, high={}
  - By status: open={}, in_progress={}, resolved={}, closed={}
  - By feature: {feature counts}
  
  TOP REPORTED ROUTES:
  - {route}: {count} reports
  
  PATTERNS:
  {list of duplicate groups with similar descriptions}
  
  Generate:
  1. Summary paragraph
  2. Top 3-5 patterns found (with count and suggestion for each)
  3. Critical areas (routes that need attention)
  4. Recommendations for the development team
  ```
- Parse response into structured JSON.
- Store in `bug_report_analytics_cache` with `expiresAt = now() + 4 hours`.
- Update job return value with the structured data.
- Budget gating: apply the same budget check as other OpenAI worker jobs. If budget exceeded, return `{ skipped: true, reason: 'budget_exceeded' }`.

**Touches:**
- `apps/worker/src/jobs/bug-report-analytics.job.ts` (NEW)

### REQ-WRK-04: `bug-report-digest.job.ts`

**Goal:** Weekly email digest with bug report statistics.

**Note:** This job is implemented ONLY if SMTP is configured (checked at runtime). If not configured, the scheduled task logs a warning and skips.

**Acceptance:**
- Same as REQ-NOT-05.
- `apps/worker/src/scheduler/bug-report-digest.scheduler.ts` registers a `toad-scheduler` `SimpleIntervalJob` or `CronJob`.
- The job handler calls the digest logic directly (not via BullMQ — it's lightweight enough for the scheduler thread).
- HTML email template is inline-styled (no CSS file dependencies).

**Touches:**
- `apps/worker/src/scheduler/bug-report-digest.scheduler.ts` (NEW)
- `apps/worker/src/jobs/bug-report-digest.job.ts` (NEW)
- `apps/worker/src/templates/bug-report-digest-email.ts` (NEW)

---

## 9. i18n — Keys

### 9.1 `bugReporter` namespace (replaced completely)

```json
{
  "bugReporter": {
    "fabTooltip": "Reportar un problema",
    "fabAriaLabel": "Abrir formulario de reporte de bugs",
    "panelTitle": "Reportar un problema",
    "closeLabel": "Cerrar",
    "discardConfirm": "¿Descartar el reporte? Los datos no enviados se perderán.",
    "discardConfirmHeader": "Descartar reporte",
    "discardButton": "Descartar",
    "stayButton": "Seguir reportando",
    "stepTitle_1": "Describe el problema",
    "stepTitle_2": "Evidencia (opcional)",
    "stepTitle_3": "Revisa tu reporte",
    "stepTitle_4": "Listo",
    "titleLabel": "Título del bug",
    "titlePlaceholder": "Ej: Error al guardar un formulario",
    "titleMax": "{current}/{max} caracteres",
    "descriptionLabel": "Descripción",
    "descriptionPlaceholder": "Describe qué ocurrió, qué esperabas que ocurriera, y cómo afecta tu trabajo.",
    "descriptionMinError": "La descripción debe tener al menos 10 caracteres.",
    "stepsLabel": "Pasos para reproducir (opcional)",
    "stepsPlaceholder": "1. Abre la página de beneficiarios\n2. Haz clic en 'Crear nuevo'\n3. Completa el formulario\n4. Presiona 'Guardar'\n5. El sistema muestra un error 500",
    "severityLabel": "Prioridad",
    "severity": {
      "low": "Baja",
      "medium": "Media",
      "high": "Alta"
    },
    "severityLowDesc": "Problema menor, no bloquea el trabajo",
    "severityMediumDesc": "Afecta el trabajo pero tiene alternativa",
    "severityHighDesc": "Bloquea completamente el trabajo",
    "mediaTitle": "Agregar evidencia (opcional)",
    "mediaScreenTitle": "Captura de pantalla",
    "mediaScreenDesc": "Toma una foto de lo que ves en pantalla para mostrarnos el problema.",
    "mediaVideoTitle": "Grabar pantalla",
    "mediaVideoDesc": "Graba un video corto mostrando el problema en acción.",
    "mediaSkipTitle": "Omitir",
    "mediaSkipDesc": "Enviar el reporte sin evidencia visual.",
    "capturing": "Capturando pantalla…",
    "screenshotEditorTitle": "Editar captura",
    "cropButton": "Recortar",
    "cropConfirm": "¿Recortar la imagen a la selección actual?",
    "annotationRectangle": "Rectángulo",
    "annotationText": "Texto",
    "annotationArrow": "Flecha",
    "undo": "Deshacer",
    "clearAll": "Limpiar todo",
    "saveAndContinue": "Guardar y continuar",
    "retake": "Volver a tomar",
    "skipScreenshot": "Omitir captura",
    "recordingTitle": "Grabar pantalla",
    "recordingMinimizedLabel": "Grabando pantalla",
    "recordingStart": "Comenzar grabación",
    "recordingStop": "Detener",
    "recordingCancel": "Cancelar",
    "recordingCountdown": "Disponible en {seconds}s",
    "recordingDisabled": "La grabación debe durar al menos 5 segundos",
    "recordingErrorPermission": "Permiso denegado. Puedes omitir el video o intentar de nuevo.",
    "recordingErrorGeneric": "Error al grabar. Omitiendo video.",
    "recordingTooShort": "La grabación debe durar al menos 5 segundos.",
    "videoPreviewTitle": "Vista previa del video",
    "useVideo": "Usar este video",
    "skipVideo": "Omitir video",
    "previewTitle": "Revisa tu reporte",
    "previewEditButton": "Editar",
    "previewTechnicalInfo": "Información técnica",
    "previewNoEvidence": "Sin evidencia",
    "previewSuggestionTitle": "Sugerencia de prioridad",
    "previewSuggestionBody": "Según la descripción, esto podría ser de prioridad **{suggested}**. ¿Quieres ajustarla?",
    "previewKeepPriority": "Mantener {current}",
    "previewChangePriority": "Cambiar a {suggested}",
    "submitButton": "Enviar reporte",
    "submitting": "Enviando reporte…",
    "reportSentTitle": "Reporte enviado",
    "reportSentMessage": "Gracias. El equipo de desarrollo revisará tu reporte pronto.",
    "reportReference": "ID de referencia:",
    "sendAnother": "Enviar otro reporte",
    "closeButton": "Cerrar",
    "errorGeneric": "Error al enviar el reporte.",
    "errorTooLarge": "El archivo es demasiado grande. Máximo 10 MB.",
    "errorRateLimited": "Demasiados reportes. Intenta de nuevo en unos minutos.",
    "errorNetwork": "Error de conexión. Verifica tu internet e intenta de nuevo.",
    "errorDuplicateWarning": "Ya reportaste un problema en esta página. ¿Es el mismo problema?",
    "duplicateYes": "Sí, es el mismo",
    "duplicateNo": "No, es diferente",
    "retry": "Reintentar",
    "draftFound": "Tienes un reporte sin terminar del {datetime}. ¿Deseas continuarlo?",
    "draftContinue": "Continuar",
    "draftDiscard": "Empezar de nuevo",
    "back": "Atrás",
    "next": "Siguiente",
    "offline": {
      "warning": "Sin conexión a internet. El reporte no se puede enviar hasta que vuelvas a conectarte."
    },
    "step1": {
      "descriptionTip": "Añade más detalles para ayudar al equipo a reproducir el problema (mínimo 30 palabras recomendadas)."
    },
    "step3": {
      "adminPanel": {
        "title": "Información técnica extendida (solo administradores)",
        "consoleErrors": "Errores de consola",
        "recentActions": "Acciones recientes",
        "userAgentDetails": "Detalles del navegador"
      }
    },
    "history": {
      "back": "Volver al reporte",
      "empty": "No tienes reportes previos.",
      "errorLoad": "No se pudo cargar el historial. Intenta de nuevo.",
      "title": "Mis reportes recientes"
    }
  }
}
```

### 9.2 `adminBugReports` namespace (extended)

```json
{
  "adminBugReports": {
    "title": "Bug Reports",
    "subtitle": "Revisa y gestiona los reportes de bugs enviados por los usuarios.",
    "analyticsTitle": "Analíticas de bugs",
    "analyticsSubtitle": "Visualiza tendencias y patrones en los reportes de bugs.",
    "filters": {
      "status": "Estado",
      "severity": "Severidad",
      "priority": "Prioridad",
      "dateRange": "Rango de fechas",
      "userId": "Usuario",
      "hasAssignment": "Asignado",
      "hasAssignmentTrue": "Asignado",
      "hasAssignmentFalse": "Sin asignar",
      "title": "Buscar por título",
      "apply": "Aplicar",
      "clear": "Limpiar"
    },
    "columns": {
      "createdAt": "Fecha",
      "title": "Título",
      "description": "Descripción",
      "severity": "Severidad",
      "priority": "Prioridad",
      "status": "Estado",
      "assigneeEmail": "Asignado a",
      "sla": "Tiempo"
    },
    "status": {
      "open": "Abierto",
      "in_progress": "En progreso",
      "resolved": "Resuelto",
      "closed": "Cerrado",
      "escalated": "Escalado"
    },
    "severity": {
      "low": "Baja",
      "medium": "Media",
      "high": "Alta"
    },
    "priority": {
      "low": "Baja",
      "medium": "Media",
      "high": "Alta",
      "critical": "Crítica"
    },
    "sla": {
      "hours": "{h}h",
      "days": "{d}d",
      "tooltip": "Abierto desde el {date}"
    },
    "kanban": {
      "open": "Abiertos ({count})",
      "in_progress": "En progreso ({count})",
      "resolved": "Resueltos ({count})",
      "closed": "Cerrados ({count})",
      "escalated": "Escalados ({count})"
    },
    "duplicateOf": "Duplicado de #{id}",
    "markDuplicate": "Marcar como duplicado",
    "unmarkDuplicate": "Desmarcar duplicado",
    "mergeDialogTitle": "Marcar como duplicado",
    "mergeDialogInstruction": "Ingresa el ID del reporte principal:",
    "mergeDialogSearch": "Buscar",
    "mergeDialogNotFound": "No se encontraron reportes.",
    "mergeDialogConfirm": "Marcar como duplicado",
    "bulk": {
      "selected": "{count} seleccionados",
      "changeStatus": "Cambiar estado",
      "assign": "Asignar a",
      "export": "Exportar selección",
      "deselectAll": "Deseleccionar todo"
    },
    "detail": {
      "tabDetail": "Detalle",
      "tabComments": "Comentarios",
      "tabHistory": "Historial",
      "description": "Descripción",
      "steps": "Pasos para reproducir",
      "answers": "Respuestas",
      "recentActions": "Acciones recientes",
      "consoleErrors": "Errores de consola",
      "screenshot": "Captura de pantalla",
      "recording": "Grabación de pantalla",
      "userAgent": "User agent",
      "pageUrl": "URL de la página",
      "evidenceNone": "No se adjuntó evidencia.",
      "duplicateBanner": "Este reporte es duplicado de #{id}"
    },
    "comments": {
      "empty": "No hay comentarios. Sé el primero en comentar.",
      "placeholder": "Escribe un comentario…",
      "send": "Enviar",
      "charCount": "{current}/{max} caracteres"
    },
    "history": {
      "title": "Historial de cambios",
      "empty": "Sin cambios de estado.",
      "changed": "Cambió estado de",
      "to": "a",
      "by": "por"
    },
    "assignment": {
      "title": "Asignación",
      "assignedTo": "Asignado a {name} ({email}) el {date} por {assigner}",
      "reassign": "Reasignar",
      "assignButton": "Asignar",
      "emailLabel": "Correo electrónico del desarrollador",
      "nameLabel": "Nombre (opcional)",
      "emailPlaceholder": "dev@ejemplo.com",
      "success": "Asignado exitosamente",
      "error": "No se pudo asignar. Intenta de nuevo."
    },
    "export": {
      "csv": "Exportar CSV",
      "pdf": "Exportar PDF",
      "pdfIndividual": "Exportar PDF",
      "generating": "Generando PDF…",
      "ready": "PDF listo",
      "download": "Descargar",
      "error": "Error al generar el PDF. Intenta de nuevo."
    },
    "analytics": {
      "kpiTotal": "Total de reportes",
      "kpiOpen": "Abiertos",
      "kpiInProgress": "En progreso",
      "kpiResolvedWeek": "Resueltos esta semana",
      "chartByPriority": "Distribución por prioridad",
      "chartByStatus": "Distribución por estado",
      "chartTrend": "Tendencia semanal",
      "chartByRoute": "Páginas más reportadas",
      "aiTitle": "Análisis de patrones (IA)",
      "aiGenerate": "Generar análisis de patrones",
      "aiRegenerate": "Regenerar",
      "aiLastAnalysis": "Último análisis: {datetime}",
      "aiAnalyzing": "Analizando {count} reportes…",
      "aiReady": "Análisis completado",
      "aiError": "No se pudo generar el análisis. Intenta de nuevo más tarde.",
      "aiEmpty": "No hay suficientes datos para mostrar análisis.",
      "periodLabel": "Período",
      "period7d": "Últimos 7 días",
      "period30d": "Últimos 30 días",
      "period90d": "Últimos 90 días",
      "periodCustom": "Personalizado"
    },
    "consoleError": {
      "js_error": "Error JS",
      "unhandled_promise": "Promesa no manejada",
      "console_error": "console.error"
    },
    "actions": {
      "changeStatus": "Estado",
      "assign": "Asignar",
      "exportPdf": "PDF",
      "escalate": "Escalar",
      "escalateConfirmHeader": "Escalar reporte",
      "escalateConfirmMessage": "¿Confirmas escalar este reporte? El estado cambiará a 'Escalado' y quedará registrado en el historial."
    },
    "escalation": {
      "button": "Escalar",
      "success": "Reporte escalado exitosamente",
      "error": "No se pudo escalar el reporte. Intenta de nuevo."
    },
    "toast": {
      "statusUpdated": "Estado actualizado a {status}",
      "statusError": "Error al actualizar el estado",
      "assigned": "Asignado exitosamente a {email}",
      "commentAdded": "Comentario agregado",
      "commentError": "Error al agregar el comentario",
      "exportQueued": "Exportación encolada. Te notificaremos cuando esté lista.",
      "exportError": "Error al exportar",
      "escalated": "Reporte escalado a estado 'Escalado'",
      "escalateError": "No se pudo escalar el reporte"
    },
    "empty": "No hay reportes que coincidan con los filtros.",
    "loadMore": "Cargar más"
  }
}
```

---

## 9.5 Supplemental Requirements — UX Improvements

### REQ-BR-NEW-01 — Offline guard

**Goal:** When the user opens the Bug Reporter panel while offline (or the connection drops while the panel is open), the panel must communicate unavailability without blocking access.

**Scope:**
- Detect offline state via `navigator.onLine` and `window` events `online` / `offline`.
- When offline: render a full-width `Message` component (`severity="warn"`) inside the `Sidebar` below the step bar, with text `t('bugReporter.offline.warning')`.
- While offline: disable the `Button` components in the Sidebar footer (`Next`, `Submit`, `Back`).
- When the connection is restored (`window` fires `online`): remove the `Message` and re-enable footer buttons automatically — no user action required.
- The panel MUST open normally regardless of online state. Never block Sidebar from rendering.
- Draft data must be preserved across the offline/online transition.

**Acceptance:**
- Disable Wi-Fi → open panel → warning `Message` visible, footer buttons disabled.
- Re-enable Wi-Fi → `Message` disappears, buttons re-enable within 1s of `online` event.
- The Zustand draft state is unchanged after the reconnection cycle.

**Touches:** `BugReporterPanel.tsx`, `useBugReporter.ts` (add `isOnline` state), i18n `bugReporter.offline.*`

---

### REQ-BR-NEW-02 — Description quality feedback

**Goal:** Provide a non-blocking inline hint when the user's description is too short, to encourage higher-quality reports.

**Scope:**
- In Step 1, below the description `InputTextarea`, render an `InlineMessage` (`severity="info"`) with text `t('bugReporter.step1.descriptionTip')` when the word count is **< 30** after a **1.5 second debounce**.
- The `InlineMessage` disappears as soon as the word count reaches 30 or more.
- The tip is purely informational — it never blocks advancing to Step 2.
- The word-count debounce resets on each keystroke (standard `useDebounce` / `setTimeout` pattern).
- Do not show the tip when the field is empty (word count = 0) — only show after the user has started typing.

**Acceptance:**
- Type 5 words → wait 1.5s → `InlineMessage` appears.
- Continue typing to 30+ words → `InlineMessage` disappears immediately.
- If user clears field and waits 1.5s → tip does NOT re-appear (word count = 0).
- `InlineMessage` never blocks the "Next" button.

**Touches:** `Step1Form.tsx`, `useBugReporter.ts` or local state hook, i18n `bugReporter.step1.descriptionTip`

---

### REQ-BR-NEW-03 — History quick-access in panel header

**Goal:** Allow users to quickly view their last 5 bug reports without leaving the panel, while preserving their current draft.

**Scope:**
- Add a `Button` with `icon="pi pi-history"` and `text` severity in the `Sidebar` header (right-aligned, next to the close button).
- Clicking the button CSS-slides in a sub-panel (Tailwind `translate-x` transition, 250ms) overlaying the main wizard content within the same `Sidebar`.
- The sub-panel lists the last 5 reports from `GET /api/user/bug-reports?limit=5`.
  - Each item shows: `title`, `status` (`Tag`), `createdAt` (relative time, e.g. "3 days ago").
  - Clicking an item expands it inline (accordion style via `Panel toggleable`) showing: `description`, `severity` (`Tag`), `pageUrl`.
- A `Button` labelled `t('bugReporter.history.back')` at the top of the sub-panel returns to the wizard.
- Form state (Zustand store) is NOT modified while browsing history — draft is preserved exactly.
- If the fetch fails or returns empty: show `Message` `severity="info"` with `t('bugReporter.history.empty')`.
- The history endpoint `GET /api/user/bug-reports?limit=5` is guarded by `withAuth` (same user's own reports only). This corresponds to REQ-ADM-16 in §5.

**Acceptance:**
- Click `pi-history` → sub-panel slides in, list of ≤5 reports shown.
- Click a report row → expands inline with description + severity + URL.
- Click "Volver" → sub-panel slides out, wizard is at the same step and same form values.
- If no reports exist: empty state `Message` shown.
- Network error: `Message severity="error"` shown, "Volver" still works.

**Touches:** `BugReporterPanel.tsx`, `BugReporterHistory.tsx` (new sub-component), `GET /api/user/bug-reports/route.ts` (new endpoint), i18n `bugReporter.history.*`

---

### REQ-BR-NEW-04 — Admin extended preview in Step 3

**Goal:** Give admin users deeper technical context during the preview step, without changing the non-admin experience.

**Scope:**
- In Step 3 (Preview), after the standard summary content, conditionally render an extra `Panel` component with `header={t('bugReporter.step3.adminPanel.title')}` and `toggleable collapsed={false}`.
- Render only when the current user has the Casbin role `admin` (check via session/context already available in the panel).
- The admin `Panel` contains three sub-sections (use `Accordion` or nested `Panel toggleable` for each):
  1. **Console errors** — full list from `consoleErrors` capture buffer (all 50 events), each item showing: `level` (`Tag`), `message`, stack trace if present (monospace `<code>` block inside a PrimeReact `Panel`).
  2. **Recent actions** — full 50-event buffer from `recentActions` (type, target, timestamp).
  3. **User agent details** — parsed UA: browser name + version, OS, device type, screen resolution, timezone.
- Non-admin users see none of this section.
- This information is captured client-side at the time the panel opens (same as current capture logic in §3 context detection).

**Acceptance:**
- Login as `admin` → open panel → reach Step 3 → admin `Panel` visible with all 3 sub-sections.
- Login as non-admin → Step 3 → admin `Panel` not rendered (not hidden, not in DOM).
- Each sub-section is independently collapsible.
- Stack traces render in monospace without overflowing the panel.

**Touches:** `Step3Preview.tsx`, session/role check utility, i18n `bugReporter.step3.adminPanel.*`

---

## 10. Execution Plan — Order of Implementation

### Phase 1: Cleanup & Schema Migration

**Dependencies:** None.

**Steps:**
1. Delete listed files (§2).
2. Run Prisma migration with new models (§1.1).
3. Run data backfill for `title` column.
4. Update Casbin policies if needed (likely not needed).
5. Build: `pnpm -w typecheck` must pass.

**Files touched:**
- Prisma schema + migration
- All deleted files (removed)

### Phase 2: Shared Schemas & Core Backend

**Dependencies:** Phase 1.

**Steps:**
1. Update `packages/shared/src/schemas/bug-report.ts` with new fields and schemas.
2. Update `apps/web/src/server/http/schemas/bug-reports.ts`.
3. REPLACE `apps/web/src/server/repositories/bug-report.repository.ts` with new CRUD operations.
4. REPLACE `apps/web/src/server/services/bug-report.service.ts` with new business logic (history, notifications, assign).
5. Implement all new API endpoints (§4, except export PDF which needs worker).
6. Build + typecheck.

### Phase 3: User-Facing Bug Reporter

**Dependencies:** Phase 2 (for submit endpoint).

**Steps:**
1. Implement `useBugReporter.ts` hook (state machine, localStorage draft, submit).
2. Implement `useScreenCapture.ts` (simplified).
3. Implement all Step components (Step1Form through Step4Done).
4. Implement BugReporterFab and BugReporterPanel.
5. Implement BugReporterMount and mount in dashboard layout.
6. Implement `POST /api/bug-reports/submit` and `GET /api/bug-reports/recent`.
7. Implement duplicate detection, draft persistence, context detection.
8. i18n keys — `bugReporter` namespace.
9. Build + typecheck + lint.

### Phase 4: Admin UI — Bug Manager

**Dependencies:** Phase 2 (for admin endpoints).

**Steps:**
1. Implement BugReportsList with enhanced columns and filters.
2. Implement Kanban view toggle.
3. Implement BugReportDetailDrawer with tabs.
4. Implement Comments, Assignment, StatusChanger, StatusHistory, SLA badge.
5. Implement BulkActions, DuplicateMerge.
6. Implement filter "Sin asignar".
7. Implement user's own reports view (`/settings/bug-reports`).
8. Implement "Bug from audit log" integration.
9. i18n keys — `adminBugReports` namespace.
10. Build + typecheck + lint.

### Phase 5: Export & Analytics (Frontend + Backend)

**Dependencies:** Phase 4 (admin UI exists).

**Steps:**
1. Implement analytics dashboard page with PrimeReact Chart components.
2. Implement analytics API endpoint with caching.
3. Implement export API endpoints (CSV + PDF enqueue).
4. Implement Export buttons in admin UI.
5. Build + typecheck.

### Phase 6: Worker Jobs

**Dependencies:** Phase 2 (for existing queue structures).

**Steps:**
1. REPLACE `apps/worker/src/jobs/bug-report-ai.job.ts` with enhanced version.
2. Implement `apps/worker/src/jobs/bug-report-pdf.job.ts` + HTML templates.
3. Implement `apps/worker/src/jobs/bug-report-analytics.job.ts`.
4. Implement `apps/worker/src/scheduler/bug-report-digest.scheduler.ts`.
5. Implement notification services (resolved in-app + email, assign email).
6. Implement trend alert check.
7. Build + typecheck + lint.

---

## 11. Global Acceptance Criteria

The implementation is considered complete when all of the following are verified:

| # | Criterion | How to verify |
|---|---|---|
| 1 | Old code fully removed | `grep -r "SupportBot\|useSupportBot\|AnnotationCanvas" apps/` returns nothing |
| 2 | Migration runs clean | `pnpm --filter @ga10/web exec prisma migrate deploy` succeeds |
| 3 | User can report a bug | Click FAB → fill form → add screenshot → preview → submit → success message |
| 4 | Draft is saved on close | Open panel, type something, close, reopen → "Continue draft?" dialog appears |
| 5 | Screenshot capture works | Click "Screenshot" → panel minimizes → capture → editor opens with crop + annotations |
| 6 | Video recording works | Click "Record" → floating bar → record 10s → preview → use video → advance to preview |
| 7 | Duplicate check works | Submit 2 bugs on same page within 24h → warning shown on 2nd |
| 8 | Rate limiting works | Submit >5 bugs in 1 hour → 429 error shown |
| 9 | Admin list shows all reports | DataBrowser with correct columns, filters work |
| 10 | Kanban view works | Switch to kanban, cards in correct columns, drag changes status |
| 11 | Detail drawer opens | Click row → drawer shows all tabs with correct data |
| 12 | Comments work | Add comment → appears in list immediately |
| 13 | Assignment works | Assign to email → email sent, assignment record created |
| 14 | Status change works | Change status → history logged, notification sent if resolved |
| 15 | Bulk actions work | Select 3 reports → bulk change status → all updated |
| 16 | Export CSV works | Click export → CSV file downloads with correct data |
| 17 | Export PDF works (list + single) | Click export → "Generating" → notification → download |
| 18 | Analytics page renders | Charts show correct data, AI analysis generates |
| 19 | User can see own reports | Settings section shows user's reports with status |
| 20 | Trend alert triggers | >3 reports on same route in 24h → alert created |
| 21 | TypeScript compiles | `pnpm -w typecheck` passes |
| 22 | Lint passes | `pnpm -w lint` passes |
| 23 | i18n complete | No missing translation keys in `bugReporter` or `adminBugReports` namespaces |
| 24 | Accessibility basic check | FAB has aria-label, form inputs have labels, focus trap works, keyboard navigation works |
| 25 | Escalation flow works | Admin clicks "Escalate" → status changes to `escalated`, violet `Tag` shown, history row inserted, no external call made |
| 26 | Offline guard works | Go offline → open panel → `Message warn` visible, footer buttons disabled → go online → `Message` gone, buttons re-enabled |
| 27 | Description quality tip works | Type < 30 words → wait 1.5s → `InlineMessage info` appears; type to ≥ 30 words → disappears |

---

## 12. Escalation

### 12.1 Current iteration (TODO)

**Status:** Planned but not yet implemented. Treat as a first-class TODO item in Phase 4.

**What is built:**
- New status value `escalated` added to the `BugReportStatus` enum in `packages/shared/src/schemas/bug-report.ts`.
- `BUG_REPORT_ALLOWED_TRANSITIONS` updated as described in §1.2.
- Admin detail drawer (`BugReportDetailDrawer.tsx`) gains an "Escalate" `Button` (icon `pi-arrow-up`, severity `warning`) visible only when current status is `open` or `in_progress`.
- Clicking "Escalate" triggers `PATCH /api/admin/bug-reports/:id/status` with `{ status: 'escalated' }`.
- A `bug_report_history` row is created for the transition.
- The status `Tag` for `escalated` uses `style={{ background: '#7c3aed', color: '#fff' }}` (violet-600) in all views (list, kanban card, drawer header, history timeline).
- No external system is called. No email sent. No webhook fired.

**What is NOT built yet (deferred to §12.2):**
- Adapter configuration UI in `/admin/settings`.
- External integration (Jira, Linear, Slack, PagerDuty, etc.).
- Automatic escalation rules (SLA breach, priority threshold).
- Escalation payload customization.

### 12.2 Future architecture — pluggable adapter pattern

When external escalation integration is implemented, it MUST follow this architecture:

**Adapter interface** (to be created in `packages/shared/src/escalation/`):

```typescript
interface EscalationAdapter {
  name: string;            // e.g. "jira", "linear", "slack"
  label: string;           // human-readable, shown in settings UI
  send(payload: EscalationPayload): Promise<{ externalId: string }>;
}

interface EscalationPayload {
  reportId: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
  priority: 'low' | 'medium' | 'high' | 'critical';
  pageUrl: string;
  reporterEmail: string;
  escalatedBy: string;     // admin email
  escalatedAt: string;     // ISO 8601
}
```

**Configuration:**
- Each adapter is configured in `/admin/settings` under a new "Escalation" tab.
- Configuration is stored in the DB (new `escalation_config` model — designed when implementing).
- Only one active adapter at a time (single active flag in config row).
- Adapter credentials (API tokens) stored encrypted, never returned to the client.

**Trigger:**
- Manual only — admin clicks "Escalate" button.
- No automatic escalation rules in v1 of the adapter pattern.
- Worker job `bug-report-escalate` (BullMQ) handles the external call asynchronously, with retry (3 attempts, exponential backoff).
- On success: `externalId` stored in `bug_report` (new column `escalationExternalId`), shown in drawer.
- On failure: `Toast` error in admin UI, `bug_report_history` row with `toStatus: 'escalation_failed'` (internal only, not user-visible status).

**Adapter implementations (future, not ordered):**
- `JiraAdapter` — creates a Jira issue via REST API v3.
- `LinearAdapter` — creates a Linear issue via GraphQL API.
- `SlackAdapter` — posts a formatted message to a configured channel.
- `PagerDutyAdapter` — triggers a PagerDuty incident.

Each adapter lives in `apps/worker/src/escalation/adapters/{name}.adapter.ts` and is registered in `apps/worker/src/escalation/registry.ts`.
