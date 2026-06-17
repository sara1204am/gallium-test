# AGENTS.md — apps/web/src/server/system-settings

**SERVER-ONLY** — never imported from a `'use client'` file.

(Exception: `constants.ts` is plain const/type-only with no server runtime, so
pure constants like `DEFAULT_LOGIN_FLAGS` are safely imported by a few UI files,
e.g. `app/_auth/AuthScreen.tsx`. The `upload.ts` module is strictly server.)

## Purpose

Constants and the asset-upload helper backing the system-settings feature. The
service logic (read/write rows, Redis cache, pub/sub) lives in
`../services/system-settings.service.ts`; this dir holds the shared key list,
defaults, and the validated upload path it calls.

## Key files

- `constants.ts` — `SYSTEM_SETTING_KEYS` (canonical `system_setting` row keys),
  enums + types (`ThemeId`, `ThemeMode`, `LocaleCode`, `LoginLayout`,
  `BrandingPreset`, `UploadField`, `PortalLoginLayout`), defaults
  (`DEFAULT_PLATFORM_NAME`, `DEFAULT_LOGIN_FLAGS`, `DEFAULT_PORTAL_FLAGS`,
  `DEFAULT_THEME_CUSTOM`, `FONT_FAMILIES`), Redis keys (`REDIS_CACHE_KEY`,
  `REDIS_CACHE_TTL_SECONDS`, `PUBSUB_CHANNEL_UPDATED`, `PUBSUB_CHANNEL_THEME`),
  and upload limits (`UPLOAD_MAX_BYTES`, `UPLOAD_ALLOWED_MIMES`, `FAVICON_SIZES`).
- `upload.ts` — `uploadSystemAsset(field, filename, buffer, declaredMime)` and
  `deleteSystemAsset(key)`. Validates size + mime (magic-bytes via `file-type`),
  sanitizes SVGs with `isomorphic-dompurify`, then writes via `../storage`.

## What it talks to

- `constants.ts` consumed by `../services/system-settings.service.ts`,
  `../repositories`, and Zod schemas (to constrain the upload `field` enum).
- `upload.ts` uses `../storage` and throws `ValidationError` from `../http/errors`;
  invoked from `app/api/admin/system-settings/upload/route.ts`.

## Critical files

- `upload.ts` — security-sensitive. Enforces magic-byte mime check
  (declared vs detected) and DOMPurify SVG sanitization; keep both on any change.
