# tracking — Telemetry mount points

Thin Client Components that mount a tracking hook inside the authenticated shell. Each returns `null` — the hook owns all side effects. No UI, no i18n.

## Files

- `PageTrackingMount.tsx` — mounts `usePageTracking` (`@/hooks/usePageTracking`); records route/page-view telemetry.
- `ConsoleCaptureMount.tsx` — mounts `useConsoleCapture` (`@/hooks/useConsoleCapture`); captures console output for diagnostics.

## Consumers

Both are rendered once by `components/AppShell/index.tsx`.

## Notes

- Presentational glue only. All logic lives in the respective hooks under `@/hooks`.
