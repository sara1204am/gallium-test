# AGENTS.md — apps/web/src/hooks

Cross-cutting React hooks reused across features. A hook used by only one feature does
**not** belong here — co-locate it in that feature's directory.

## Layout

Client hooks. The current set covers:

- **AI:** `useAIAgent`, `useAIAutoSuggest`, `useAICapability`, `useAnomalyDetect`,
  `useContextualHelp`, `useVoiceFill`.
- **Bug reporter:** `useBugReporter` (context capture for the in-app reporter),
  `useScreenCapture` (getDisplayMedia + MediaRecorder + html2canvas).
- **i18n:** `useTranslation`, `useDynamicTranslation`, `useCatalogTranslation`.
- **Data / offline:** `useConnectivity` (unified online/sync status from the Zustand
  `connectivityStore`/`syncStore`; replaced the two legacy online-status hooks deleted in UX-002),
  `useOfflineSync`, `useWebSocket`, `useFormAutosave`, `useRecentItems`.
- **UI:** `useConfirmDelete`, `useLibraryUpload` (v2/UPL-007: online flow keeps the
  presign→PUT→confirm→scan path; when `connectivityStore.status === 'offline'` it
  stages the file to OPFS + enqueues an `uploadOp` and marks the row `pending`,
  driven by the pure `lib/upload/state-machine.ts`; the upload worker finishes it
  on reconnect).

## Conventions

- Name `use*`; one hook per file; named export.
- Hooks never import from `src/server/*` — server data comes via TanStack Query against a
  Route Handler, or via a `lib/api/*` client.
- Side effects go in `useEffect`; clean up listeners, subscriptions and timers on unmount.
- Keep returned objects/callbacks stable (memoize) when consumers depend on identity.

## Read first

- `.claude/rules/react-patterns.md`
