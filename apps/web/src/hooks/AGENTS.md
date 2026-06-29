# AGENTS.md — apps/web/src/hooks

Cross-cutting React hooks reused across features. A hook used by only one feature does
**not** belong here — co-locate it in that feature's directory.

## Layout

Client hooks (one per file, named export). Grouped by area; the list is
representative, not exhaustive — `ls` the dir for the full set:

- **AI:** `useAIAgent`, `useAIAutoSuggest`, `useAICapability`, `useAnomalyDetect`,
  `useContextualHelp`, `useVoiceFill`.
- **Bug reporter:** `useConsoleCapture` (in-app reporter context capture),
  `useScreenCapture` (getDisplayMedia + MediaRecorder + html2canvas).
- **i18n / catalogs:** `useTranslation`, `useDynamicTranslation`,
  `useCatalogTranslation`, `useCatalogs`.
- **Data / offline:** `useConnectivity` (unified online/sync status from the Zustand
  `connectivityStore`/`syncStore`; replaced the two legacy online-status hooks deleted in UX-002),
  `useOfflineSync`, `useWebSocket`, `useNotificationSocket`, `useFormAutosave`,
  `useRecentItems`, `useLibraryOffline`, `usePushSubscription`, `usePwaInstall`.
- **Auth / session:** `useSession`, `useReauth`, `useIdleTimeout` (idle logout,
  see `../server/auth`), `useVersionStatus`.
- **Import wizard:** `useImportWizard`, `useImportValidate`, `useImportExecution`,
  `useImportHistory`, `useImportTemplates`, `useImportQuality`,
  `useImportErrorExplainer`.
- **Report designer:** `use-report`, `useReportCanvas`, `useReportKeyboard`.
- **UI / forms:** `useConfirmDelete`, `useFocusTrap`, `useTrackDirty`,
  `useUnsavedChangesGuard`, `usePageTracking`, `useLibraryUpload` (v2/UPL-007:
  online flow keeps the presign→PUT→confirm→scan path; when
  `connectivityStore.status === 'offline'` it stages the file to OPFS + enqueues
  an `uploadOp` and marks the row `pending`, driven by the pure
  `lib/upload/state-machine.ts`; the upload worker finishes it on reconnect).
- **`portal/`** — beneficiary-portal-only hooks (`useAssistant`,
  `useNotifications`, `usePortalUser`); keep portal hooks here, not mixed with staff.

## Conventions

- Name `use*`; one hook per file; named export.
- Hooks never import from `src/server/*` — server data comes via TanStack Query against a
  Route Handler, or via a `lib/api/*` client.
- Side effects go in `useEffect`; clean up listeners, subscriptions and timers on unmount.
- Keep returned objects/callbacks stable (memoize) when consumers depend on identity.

## Read first

- `.claude/rules/react-patterns.md`
