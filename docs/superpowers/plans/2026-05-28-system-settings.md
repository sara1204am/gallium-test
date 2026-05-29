# System Settings (Superadmin) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `/admin/system-settings` (superadmin only) with 5 tabs (Themes, Language, Branding, Login, Consent), rewire `/login` and `/consent` to consume those settings, retire the legacy `/admin/settings/theme` editor.

**Architecture:** RSC pages render under a shared shell layout; each tab is a client component using TanStack Query against per-section PUT endpoints backed by a single `system_setting` k/v table. Public unauthenticated endpoints expose branding + login config so the SSR `/login` page has zero-flash configuration. Redis caches reads (60 s TTL); BullMQ `generate-favicon-sizes` job produces 5 favicon variants offline.

**Tech Stack:** Next.js 15 + React 19 + TypeScript strict, Prisma 6/PostgreSQL, Redis 7 + BullMQ, MinIO via `@aws-sdk/client-s3`, PrimeReact + Tailwind v4, TanStack Query v5, React Hook Form + Zod, next-intl, raw `ws`, Vitest + RTL + Playwright, `sharp` (new), `file-type` (new), `isomorphic-dompurify`.

**Reference spec:** `docs/superpowers/specs/2026-05-28-system-settings-design.md`

**Reference handoff:** `tmp/admin_panel/design_handoff_system_settings/` — `README.md` (tokens, layout, copy), `admin/panel-data.js` (THEMES_DATA, LOCALES_DATA, FONTS_DATA, LOGIN_LAYOUTS, PRESET_LOGOS), `admin/{theme,language,branding,login,consent}-tab.jsx` (component reference).

**Conventions:** `.claude/rules/{server-layer,prisma,react-patterns,auth-acl,security,storage}.md`. All UI strings via `useTranslations()`. No `any`. Server code never imported by client.

---

## WAVE 0 — DB & Contracts (sequential, blocks everything)

### Task 0.1: Prisma schema — add `system_setting`, drop `app_theme`

**Files:**
- Modify: `apps/web/prisma/schema.prisma` (replace `app_theme` block at lines ~1178-1194)
- Create: Prisma migration

- [ ] **Step 1: Edit schema.** In `apps/web/prisma/schema.prisma`, delete the `model app_theme { ... }` block (lines ~1178-1194). Replace with:

```prisma
// ─── System Settings (k/v store, superadmin) ─────────────────────────────────
model system_setting {
  key       String   @id @db.VarChar(64)
  value     Json
  updatedAt DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamp(0)
  updatedBy String   @map("updated_by") @db.VarChar(50)
}
```

Leave `user_theme_preference` untouched.

- [ ] **Step 2: Create migration.** Run from repo root:

```bash
cd apps/web && pnpm prisma migrate dev --name system_settings --create-only
```

Expected: a folder `prisma/migrations/<ts>_system_settings/migration.sql` is created with the generated DDL but NOT yet applied.

- [ ] **Step 3: Replace migration SQL.** Open the new `migration.sql` and replace its contents entirely with:

```sql
-- Create system_setting table
CREATE TABLE "system_setting" (
    "key" VARCHAR(64) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" VARCHAR(50) NOT NULL,
    CONSTRAINT "system_setting_pkey" PRIMARY KEY ("key")
);

-- Backfill: if a global app_theme exists, copy its colors into theme_custom
INSERT INTO "system_setting" ("key", "value", "updated_by")
SELECT
  'theme_custom',
  jsonb_build_object(
    'primary',    "primary",
    'primaryFg',  "primary_fg",
    'bg',         "bg",
    'fg',         "fg",
    'border',     "border",
    'muted',      "muted",
    'danger',     "danger",
    'radius',     "radius"
  ),
  COALESCE("updated_by", 'system')
FROM "app_theme"
WHERE "office_id" IS NULL
LIMIT 1
ON CONFLICT ("key") DO NOTHING;

-- Defaults for all 13 canonical keys (idempotent)
INSERT INTO "system_setting" ("key", "value", "updated_by") VALUES
  ('theme_default',          '"default"',     'system'),
  ('theme_mode',              '"light"',       'system'),
  ('default_locale',          '"es"',          'system'),
  ('branding_logo_h',         'null',          'system'),
  ('branding_logo_v',         'null',          'system'),
  ('branding_favicon',        'null',          'system'),
  ('branding_favicon_sizes',  'null',          'system'),
  ('branding_preset',         'null',          'system'),
  ('login_layout',            '"split-right"', 'system'),
  ('login_solid_color',       '"#2563eb"',     'system'),
  ('login_overlay_text',      '""',            'system'),
  ('login_images',            '[]',            'system'),
  ('consent_style',           '{"cardBg":"#ffffff","cardFg":"#0f172a","accentColor":"#2563eb","borderColor":"#e2e8f0","fontFamily":"system-ui, -apple-system, sans-serif","showLogo":true,"bannerUrl":null}', 'system')
ON CONFLICT ("key") DO NOTHING;

-- Defaults for theme_custom only when not backfilled above
INSERT INTO "system_setting" ("key", "value", "updated_by") VALUES
  ('theme_custom', '{"primary":"#2563eb","primaryFg":"#ffffff","bg":"#ffffff","fg":"#0f172a","border":"#e2e8f0","muted":"#64748b","danger":"#ef4444","radius":"6px"}', 'system')
ON CONFLICT ("key") DO NOTHING;

-- Drop legacy app_theme table
DROP TABLE "app_theme";
```

- [ ] **Step 4: Apply migration.** Run:

```bash
cd apps/web && pnpm prisma migrate dev
```

Expected: migration applied; client regenerated.

- [ ] **Step 5: Smoke-check DB.** Run:

```bash
cd apps/web && pnpm prisma db execute --stdin <<'SQL'
SELECT key, value FROM system_setting ORDER BY key;
SQL
```

Expected: 13 rows printed including `theme_default = "default"`, `default_locale = "es"`, `consent_style = {...}`.

- [ ] **Step 6: Commit.**

```bash
git add apps/web/prisma/schema.prisma apps/web/prisma/migrations
git commit -m "feat(system-settings): add system_setting table, drop app_theme"
```

---

### Task 0.2: Casbin policy seed update

**Files:**
- Modify: `apps/web/prisma/seed.ts` (search for the existing `theme:*` policy seed)

- [ ] **Step 1: Read existing seed.** Open `apps/web/prisma/seed.ts` and grep within for `theme:*` to locate the policy seed block.

- [ ] **Step 2: Replace `theme:*` policy with `system_settings:*`.** In the casbin policies list/seed, replace:

```ts
{ ptype: 'p', v0: 'role:superadmin', v1: 'theme:*', v2: 'admin' },
```

with:

```ts
{ ptype: 'p', v0: 'role:superadmin', v1: 'system_settings:*', v2: 'admin' },
```

If there are multiple `theme:*` entries (e.g. for `admin` role), drop all of them — only superadmin gets `system_settings:*`.

- [ ] **Step 3: Re-run seed (idempotent).** Run:

```bash
cd apps/web && pnpm tsx prisma/seed.ts
```

Expected: completes without error; casbin reload triggered.

- [ ] **Step 4: Commit.**

```bash
git add apps/web/prisma/seed.ts
git commit -m "feat(system-settings): replace theme:* casbin policy with system_settings:*"
```

---

### Task 0.3: Install new dependencies

**Files:**
- Modify: `apps/web/package.json`, `apps/worker/package.json`

- [ ] **Step 1: Add `sharp` and `file-type` to web.** Run from repo root:

```bash
pnpm --filter @ga10/web add sharp@^0.33 file-type@^19
```

- [ ] **Step 2: Add `sharp` to worker.** Run:

```bash
pnpm --filter @ga10/worker add sharp@^0.33
```

- [ ] **Step 3: Verify imports compile.** Run:

```bash
pnpm -w typecheck
```

Expected: passes.

- [ ] **Step 4: Commit.**

```bash
git add package.json pnpm-lock.yaml apps/web/package.json apps/worker/package.json
git commit -m "feat(system-settings): add sharp + file-type deps"
```

---

### Task 0.4: Shared constants module

**Files:**
- Create: `apps/web/src/server/system-settings/constants.ts`

- [ ] **Step 1: Create the constants file.** Write:

```ts
// Canonical key list for system_setting rows. Used by repository for bulk reads
// and by Zod schemas to constrain the upload `field` enum.

export const SYSTEM_SETTING_KEYS = [
  'theme_default',
  'theme_mode',
  'theme_custom',
  'default_locale',
  'branding_logo_h',
  'branding_logo_v',
  'branding_favicon',
  'branding_favicon_sizes',
  'branding_preset',
  'login_layout',
  'login_solid_color',
  'login_overlay_text',
  'login_images',
  'consent_style',
] as const;

export type SystemSettingKey = (typeof SYSTEM_SETTING_KEYS)[number];

export const THEME_IDS = ['default', 'ocean', 'forest', 'sunset', 'custom'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const THEME_MODES = ['light', 'dark'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const;
export type LocaleCode = (typeof LOCALES)[number];

export const LOGIN_LAYOUTS = [
  'split-left',
  'split-right',
  'fullbg-modal',
  'solid-color-modal',
] as const;
export type LoginLayout = (typeof LOGIN_LAYOUTS)[number];

export const BRANDING_PRESETS = [
  'filled',
  'outline',
  'gradient',
  'mono',
  'rounded',
  'sharp',
] as const;
export type BrandingPreset = (typeof BRANDING_PRESETS)[number];

export const UPLOAD_FIELDS = [
  'logoH',
  'logoV',
  'favicon',
  'loginImage',
  'consentBanner',
] as const;
export type UploadField = (typeof UPLOAD_FIELDS)[number];

export const FONT_FAMILIES = [
  { id: 'system', label: 'System UI', css: 'system-ui, -apple-system, sans-serif' },
  { id: 'inter', label: 'Inter', css: '"Inter", sans-serif' },
  { id: 'lato', label: 'Lato', css: '"Lato", sans-serif' },
  { id: 'roboto', label: 'Roboto', css: '"Roboto", sans-serif' },
  { id: 'poppins', label: 'Poppins', css: '"Poppins", sans-serif' },
  { id: 'noto', label: 'Noto Sans', css: '"Noto Sans", sans-serif' },
] as const;

export const REDIS_CACHE_KEY = 'system:settings:v1';
export const REDIS_CACHE_TTL_SECONDS = 60;
export const PUBSUB_CHANNEL_UPDATED = 'system_settings:updated';
export const PUBSUB_CHANNEL_THEME = 'theme:updated:global';

export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const UPLOAD_ALLOWED_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
] as const;

export const FAVICON_SIZES = [512, 192, 180, 32, 16] as const;
export type FaviconSize = (typeof FAVICON_SIZES)[number];

export const DEFAULT_THEME_CUSTOM = {
  primary: '#2563eb',
  primaryFg: '#ffffff',
  bg: '#ffffff',
  fg: '#0f172a',
  border: '#e2e8f0',
  muted: '#64748b',
  danger: '#ef4444',
  radius: '6px',
} as const;

export const DEFAULT_CONSENT_STYLE = {
  cardBg: '#ffffff',
  cardFg: '#0f172a',
  accentColor: '#2563eb',
  borderColor: '#e2e8f0',
  fontFamily: 'system-ui, -apple-system, sans-serif',
  showLogo: true,
  bannerUrl: null as string | null,
} as const;
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/server/system-settings/constants.ts
git commit -m "feat(system-settings): add constants module"
```

---

### Task 0.5: Zod schemas (per-section)

**Files:**
- Create: `apps/web/src/server/http/schemas/system-settings.ts`

- [ ] **Step 1: Write schemas.** Write:

```ts
import { z } from 'zod';
import {
  BRANDING_PRESETS,
  LOCALES,
  LOGIN_LAYOUTS,
  THEME_IDS,
  THEME_MODES,
  UPLOAD_FIELDS,
} from '../../system-settings/constants';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'hex_color');
const cssLength = z.string().regex(/^\d+(\.\d+)?(px|rem|em)$/, 'css_length');
const storageKey = z.string().min(1).max(512);

export const themeTokensSchema = z.object({
  primary: hexColor,
  primaryFg: hexColor,
  bg: hexColor,
  fg: hexColor,
  border: hexColor,
  muted: hexColor,
  danger: hexColor,
  radius: cssLength,
}).strict();
export type ThemeTokens = z.infer<typeof themeTokensSchema>;

export const themesUpdateSchema = z.object({
  defaultId: z.enum(THEME_IDS),
  mode: z.enum(THEME_MODES),
  customColors: themeTokensSchema.optional(),
}).strict();
export type ThemesUpdateInput = z.infer<typeof themesUpdateSchema>;

export const languageUpdateSchema = z.object({
  locale: z.enum(LOCALES),
}).strict();
export type LanguageUpdateInput = z.infer<typeof languageUpdateSchema>;

export const brandingUpdateSchema = z.object({
  logoHKey: storageKey.nullable(),
  logoVKey: storageKey.nullable(),
  faviconKey: storageKey.nullable(),
  presetId: z.enum(BRANDING_PRESETS).nullable(),
}).strict().refine(
  (v) => !(v.presetId && (v.logoHKey || v.logoVKey)),
  { message: 'preset_and_custom_logo_conflict' },
);
export type BrandingUpdateInput = z.infer<typeof brandingUpdateSchema>;

export const loginUpdateSchema = z.object({
  layout: z.enum(LOGIN_LAYOUTS),
  solidColor: hexColor,
  overlayText: z.string().max(280),
  imageKeys: z.array(storageKey).max(6),
}).strict();
export type LoginUpdateInput = z.infer<typeof loginUpdateSchema>;

export const consentUpdateSchema = z.object({
  cardBg: hexColor,
  cardFg: hexColor,
  accentColor: hexColor,
  borderColor: hexColor,
  fontFamily: z.string().min(1).max(120),
  showLogo: z.boolean(),
  bannerKey: storageKey.nullable(),
}).strict();
export type ConsentUpdateInput = z.infer<typeof consentUpdateSchema>;

export const uploadFieldSchema = z.enum(UPLOAD_FIELDS);
export type UploadFieldInput = z.infer<typeof uploadFieldSchema>;
```

- [ ] **Step 2: Typecheck.** Run:

```bash
pnpm -w typecheck
```

Expected: passes.

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/server/http/schemas/system-settings.ts
git commit -m "feat(system-settings): zod schemas per section"
```

---

### Task 0.6: Repository

**Files:**
- Create: `apps/web/src/server/repositories/system-setting.repository.ts`
- Create: `apps/web/src/server/repositories/system-setting.repository.test.ts`

- [ ] **Step 1: Write the failing test.** Create the test file with:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  findAllSettings,
  findSetting,
  upsertSystemSetting,
} from './system-setting.repository';

const findManyMock = vi.fn();
const findUniqueMock = vi.fn();
const upsertMock = vi.fn();
const prismaMock = {
  system_setting: {
    findMany: findManyMock,
    findUnique: findUniqueMock,
    upsert: upsertMock,
  },
} as unknown as Parameters<typeof findAllSettings>[0];

beforeEach(() => {
  findManyMock.mockReset();
  findUniqueMock.mockReset();
  upsertMock.mockReset();
});

describe('system-setting.repository', () => {
  it('findAllSettings returns object keyed by setting key', async () => {
    findManyMock.mockResolvedValue([
      { key: 'theme_default', value: 'default' },
      { key: 'default_locale', value: 'es' },
    ]);
    const result = await findAllSettings(prismaMock);
    expect(result).toEqual({ theme_default: 'default', default_locale: 'es' });
  });

  it('findSetting returns value for key', async () => {
    findUniqueMock.mockResolvedValue({ key: 'theme_mode', value: 'dark' });
    const v = await findSetting(prismaMock, 'theme_mode');
    expect(v).toBe('dark');
  });

  it('findSetting returns null for missing key', async () => {
    findUniqueMock.mockResolvedValue(null);
    const v = await findSetting(prismaMock, 'theme_mode');
    expect(v).toBeNull();
  });

  it('upsertSystemSetting calls upsert with proper args', async () => {
    upsertMock.mockResolvedValue(undefined);
    await upsertSystemSetting(prismaMock, 'theme_default', 'ocean', 'user-1');
    expect(upsertMock).toHaveBeenCalledWith({
      where: { key: 'theme_default' },
      create: { key: 'theme_default', value: 'ocean', updatedBy: 'user-1' },
      update: { value: 'ocean', updatedBy: 'user-1' },
    });
  });
});
```

- [ ] **Step 2: Run test (expect fail).** Run:

```bash
pnpm --filter @ga10/web exec vitest run src/server/repositories/system-setting.repository.test.ts
```

Expected: FAIL (file not found).

- [ ] **Step 3: Write implementation.** Create `system-setting.repository.ts`:

```ts
import type { Prisma, PrismaClient } from '@prisma/client';
import type { SystemSettingKey } from '../system-settings/constants';

type Tx = PrismaClient | Prisma.TransactionClient;

export async function findAllSettings(
  prisma: Tx,
): Promise<Partial<Record<SystemSettingKey, Prisma.JsonValue>>> {
  const rows = await prisma.system_setting.findMany({
    select: { key: true, value: true },
  });
  const out: Partial<Record<SystemSettingKey, Prisma.JsonValue>> = {};
  for (const r of rows) out[r.key as SystemSettingKey] = r.value as Prisma.JsonValue;
  return out;
}

export async function findSetting(
  prisma: Tx,
  key: SystemSettingKey,
): Promise<Prisma.JsonValue | null> {
  const row = await prisma.system_setting.findUnique({
    where: { key },
    select: { value: true },
  });
  return row ? (row.value as Prisma.JsonValue) : null;
}

export async function upsertSystemSetting(
  prisma: Tx,
  key: SystemSettingKey,
  value: Prisma.InputJsonValue,
  updatedBy: string,
): Promise<void> {
  await prisma.system_setting.upsert({
    where: { key },
    create: { key, value, updatedBy },
    update: { value, updatedBy },
  });
}
```

- [ ] **Step 4: Run tests (expect pass).** Run:

```bash
pnpm --filter @ga10/web exec vitest run src/server/repositories/system-setting.repository.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 5: Commit.**

```bash
git add apps/web/src/server/repositories/system-setting.repository.ts apps/web/src/server/repositories/system-setting.repository.test.ts
git commit -m "feat(system-settings): repository for k/v store"
```

---

## WAVE 1 — Service & APIs

### Task 1.1: Service — DTOs + read paths (getAll, getBranding, getLoginConfig, getConsentStyle)

**Files:**
- Create: `apps/web/src/server/services/system-settings.service.ts`

- [ ] **Step 1: Create the service file with DTO types and read functions.** Write:

```ts
import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { findAllSettings } from '../repositories/system-setting.repository';
import { storage } from '../storage';
import { redis } from '../redis';
import {
  DEFAULT_CONSENT_STYLE,
  DEFAULT_THEME_CUSTOM,
  REDIS_CACHE_KEY,
  REDIS_CACHE_TTL_SECONDS,
  type LocaleCode,
  type LoginLayout,
  type BrandingPreset,
  type SystemSettingKey,
  type ThemeId,
  type ThemeMode,
} from '../system-settings/constants';

// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface ThemeTokensDto {
  primary: string; primaryFg: string; bg: string; fg: string;
  border: string; muted: string; danger: string; radius: string;
}
export interface ThemesDto {
  defaultId: ThemeId;
  mode: ThemeMode;
  customColors: ThemeTokensDto;
}
export interface LanguageDto { locale: LocaleCode; }
export interface BrandingDto {
  logoH: string | null;
  logoV: string | null;
  favicon: string | null;
  faviconSizes: Record<'512' | '192' | '180' | '32' | '16', string> | null;
  preset: BrandingPreset | null;
}
export interface LoginDto {
  layout: LoginLayout;
  solidColor: string;
  overlayText: string;
  imageUrls: string[];
}
export interface ConsentStyleDto {
  cardBg: string; cardFg: string; accentColor: string; borderColor: string;
  fontFamily: string; showLogo: boolean; bannerUrl: string | null;
}
export interface AllSettingsDto {
  themes: ThemesDto;
  language: LanguageDto;
  branding: BrandingDto;
  login: LoginDto;
  consent: ConsentStyleDto;
}

// ─── Internal cache ──────────────────────────────────────────────────────────

type RawSettings = Partial<Record<SystemSettingKey, Prisma.JsonValue>>;

async function loadRaw(ctx: RequestContext): Promise<RawSettings> {
  const cached = await redis.get(REDIS_CACHE_KEY).catch(() => null);
  if (cached) {
    try { return JSON.parse(cached) as RawSettings; } catch { /* fall through */ }
  }
  const raw = await findAllSettings(ctx.prisma);
  await redis.set(REDIS_CACHE_KEY, JSON.stringify(raw), 'EX', REDIS_CACHE_TTL_SECONDS).catch(() => null);
  return raw;
}

function s(raw: RawSettings, key: SystemSettingKey): unknown {
  return raw[key] ?? null;
}

// ─── Storage key → URL resolution ────────────────────────────────────────────

const URL_TTL_SECONDS = 24 * 60 * 60;

async function resolveKey(key: string | null): Promise<string | null> {
  if (!key) return null;
  return storage.presign(key, 'get', URL_TTL_SECONDS);
}

async function resolveFaviconSizes(
  sizes: RawSettings['branding_favicon_sizes'],
): Promise<BrandingDto['faviconSizes']> {
  if (!sizes || typeof sizes !== 'object' || Array.isArray(sizes)) return null;
  const obj = sizes as Record<string, string>;
  const out: Record<string, string> = {};
  for (const size of ['512', '192', '180', '32', '16'] as const) {
    const k = obj[size];
    if (!k) return null;
    out[size] = await storage.presign(k, 'get', URL_TTL_SECONDS);
  }
  return out as BrandingDto['faviconSizes'];
}

// ─── Read paths ──────────────────────────────────────────────────────────────

export async function getAllSystemSettings(ctx: RequestContext): Promise<AllSettingsDto> {
  const raw = await loadRaw(ctx);
  const themes: ThemesDto = {
    defaultId: (s(raw, 'theme_default') as ThemeId) ?? 'default',
    mode: (s(raw, 'theme_mode') as ThemeMode) ?? 'light',
    customColors: (s(raw, 'theme_custom') as ThemeTokensDto) ?? { ...DEFAULT_THEME_CUSTOM },
  };
  const language: LanguageDto = { locale: (s(raw, 'default_locale') as LocaleCode) ?? 'es' };

  const branding: BrandingDto = {
    logoH: await resolveKey(s(raw, 'branding_logo_h') as string | null),
    logoV: await resolveKey(s(raw, 'branding_logo_v') as string | null),
    favicon: await resolveKey(s(raw, 'branding_favicon') as string | null),
    faviconSizes: await resolveFaviconSizes(s(raw, 'branding_favicon_sizes') as RawSettings['branding_favicon_sizes']),
    preset: (s(raw, 'branding_preset') as BrandingPreset | null) ?? null,
  };

  const imageKeys = (s(raw, 'login_images') as string[]) ?? [];
  const imageUrls: string[] = [];
  for (const k of imageKeys) {
    const url = await resolveKey(k);
    if (url) imageUrls.push(url);
  }
  const login: LoginDto = {
    layout: (s(raw, 'login_layout') as LoginLayout) ?? 'split-right',
    solidColor: (s(raw, 'login_solid_color') as string) ?? '#2563eb',
    overlayText: (s(raw, 'login_overlay_text') as string) ?? '',
    imageUrls,
  };

  const cs = (s(raw, 'consent_style') as Record<string, unknown>) ?? { ...DEFAULT_CONSENT_STYLE };
  const bannerKey = (cs.bannerUrl as string | null) ?? null;
  const consent: ConsentStyleDto = {
    cardBg: String(cs.cardBg ?? DEFAULT_CONSENT_STYLE.cardBg),
    cardFg: String(cs.cardFg ?? DEFAULT_CONSENT_STYLE.cardFg),
    accentColor: String(cs.accentColor ?? DEFAULT_CONSENT_STYLE.accentColor),
    borderColor: String(cs.borderColor ?? DEFAULT_CONSENT_STYLE.borderColor),
    fontFamily: String(cs.fontFamily ?? DEFAULT_CONSENT_STYLE.fontFamily),
    showLogo: Boolean(cs.showLogo ?? DEFAULT_CONSENT_STYLE.showLogo),
    bannerUrl: await resolveKey(bannerKey),
  };

  return { themes, language, branding, login, consent };
}

export async function getSystemBranding(ctx: RequestContext): Promise<BrandingDto> {
  return (await getAllSystemSettings(ctx)).branding;
}

export async function getSystemLoginConfig(ctx: RequestContext): Promise<LoginDto> {
  return (await getAllSystemSettings(ctx)).login;
}

export async function getSystemConsentStyle(ctx: RequestContext): Promise<ConsentStyleDto> {
  return (await getAllSystemSettings(ctx)).consent;
}

export async function getSystemDefaultLocale(ctx: RequestContext): Promise<LocaleCode> {
  return (await getAllSystemSettings(ctx)).language.locale;
}
```

- [ ] **Step 2: Typecheck.** Run:

```bash
pnpm -w typecheck
```

Expected: passes.

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/server/services/system-settings.service.ts
git commit -m "feat(system-settings): service read paths + DTOs"
```

---

### Task 1.2: Service — write paths (PUT per section) + invalidation

**Files:**
- Modify: `apps/web/src/server/services/system-settings.service.ts`

- [ ] **Step 1: Append imports and helpers.** Add at the top of the existing imports:

```ts
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { upsertSystemSetting } from '../repositories/system-setting.repository';
import {
  PUBSUB_CHANNEL_THEME,
  PUBSUB_CHANNEL_UPDATED,
} from '../system-settings/constants';
import type {
  ThemesUpdateInput,
  LanguageUpdateInput,
  BrandingUpdateInput,
  LoginUpdateInput,
  ConsentUpdateInput,
} from '../http/schemas/system-settings';
```

Append at the bottom of the file:

```ts
// ─── Auth + invalidation helpers ─────────────────────────────────────────────

async function requireSuperadmin(roles: string[]): Promise<void> {
  if (!(await enforce(roles, 'system_settings:*', 'admin'))) {
    throw new ForbiddenError('system_settings_admin_denied');
  }
}

async function invalidateCache(): Promise<void> {
  await redis.del(REDIS_CACHE_KEY).catch(() => null);
  await redis.publish(PUBSUB_CHANNEL_UPDATED, '{}').catch(() => null);
}

// ─── Write paths ─────────────────────────────────────────────────────────────

export async function putThemes(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: ThemesUpdateInput,
): Promise<ThemesDto> {
  await requireSuperadmin(roles);
  await upsertSystemSetting(ctx.prisma, 'theme_default', input.defaultId, userId);
  await upsertSystemSetting(ctx.prisma, 'theme_mode', input.mode, userId);
  if (input.customColors) {
    await upsertSystemSetting(ctx.prisma, 'theme_custom', input.customColors, userId);
  }
  await invalidateCache();
  const all = await getAllSystemSettings(ctx);
  await redis.publish(PUBSUB_CHANNEL_THEME, JSON.stringify(all.themes)).catch(() => null);
  return all.themes;
}

export async function putLanguage(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: LanguageUpdateInput,
): Promise<LanguageDto> {
  await requireSuperadmin(roles);
  await upsertSystemSetting(ctx.prisma, 'default_locale', input.locale, userId);
  await invalidateCache();
  // i18n cache invalidation (request.ts uses 60s TTL via redis key set by middleware)
  await redis.del('i18n:default_locale').catch(() => null);
  return { locale: input.locale };
}

export async function putBranding(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: BrandingUpdateInput,
): Promise<BrandingDto> {
  await requireSuperadmin(roles);
  await upsertSystemSetting(ctx.prisma, 'branding_logo_h', input.logoHKey, userId);
  await upsertSystemSetting(ctx.prisma, 'branding_logo_v', input.logoVKey, userId);
  await upsertSystemSetting(ctx.prisma, 'branding_favicon', input.faviconKey, userId);
  await upsertSystemSetting(ctx.prisma, 'branding_preset', input.presetId, userId);
  if (!input.faviconKey) {
    await upsertSystemSetting(ctx.prisma, 'branding_favicon_sizes', null, userId);
  }
  await invalidateCache();
  return getSystemBranding(ctx);
}

export async function putLogin(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: LoginUpdateInput,
): Promise<LoginDto> {
  await requireSuperadmin(roles);
  await upsertSystemSetting(ctx.prisma, 'login_layout', input.layout, userId);
  await upsertSystemSetting(ctx.prisma, 'login_solid_color', input.solidColor, userId);
  await upsertSystemSetting(ctx.prisma, 'login_overlay_text', input.overlayText, userId);
  await upsertSystemSetting(ctx.prisma, 'login_images', input.imageKeys, userId);
  await invalidateCache();
  return getSystemLoginConfig(ctx);
}

export async function putConsent(
  ctx: RequestContext,
  roles: string[],
  userId: string,
  input: ConsentUpdateInput,
): Promise<ConsentStyleDto> {
  await requireSuperadmin(roles);
  const value = {
    cardBg: input.cardBg,
    cardFg: input.cardFg,
    accentColor: input.accentColor,
    borderColor: input.borderColor,
    fontFamily: input.fontFamily,
    showLogo: input.showLogo,
    bannerUrl: input.bannerKey, // stored as key; resolved on read
  };
  await upsertSystemSetting(ctx.prisma, 'consent_style', value, userId);
  await invalidateCache();
  return getSystemConsentStyle(ctx);
}

export async function setFaviconSizes(
  ctx: RequestContext,
  userId: string,
  sizes: Record<'512' | '192' | '180' | '32' | '16', string>,
): Promise<void> {
  await upsertSystemSetting(ctx.prisma, 'branding_favicon_sizes', sizes, userId);
  await invalidateCache();
}
```

- [ ] **Step 2: Typecheck.** Run:

```bash
pnpm -w typecheck
```

Expected: passes.

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/server/services/system-settings.service.ts
git commit -m "feat(system-settings): service write paths + cache invalidation"
```

---

### Task 1.3: Service — upload validation + storage

**Files:**
- Create: `apps/web/src/server/system-settings/upload.ts`

- [ ] **Step 1: Write upload helper.** Create:

```ts
import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import DOMPurify from 'isomorphic-dompurify';
import { ValidationError } from '../http/errors';
import { storage } from '../storage';
import {
  UPLOAD_ALLOWED_MIMES,
  UPLOAD_MAX_BYTES,
  type UploadField,
} from './constants';

const FIELD_TO_FOLDER: Record<UploadField, string> = {
  logoH: 'system/logo-h',
  logoV: 'system/logo-v',
  favicon: 'system/favicon',
  loginImage: 'system/login-images',
  consentBanner: 'system/consent-banner',
};

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

export interface UploadResult {
  key: string;
}

export async function uploadSystemAsset(
  field: UploadField,
  filename: string,
  buffer: Buffer,
  declaredMime: string,
): Promise<UploadResult> {
  if (buffer.byteLength > UPLOAD_MAX_BYTES) {
    throw new ValidationError({ error: 'file_too_large', maxBytes: UPLOAD_MAX_BYTES });
  }
  if (!(UPLOAD_ALLOWED_MIMES as readonly string[]).includes(declaredMime)) {
    throw new ValidationError({ error: 'mime_not_allowed' });
  }

  let actualMime = declaredMime;
  if (declaredMime !== 'image/svg+xml') {
    const detected = await fileTypeFromBuffer(buffer);
    if (!detected) throw new ValidationError({ error: 'cannot_detect_mime' });
    if (!(UPLOAD_ALLOWED_MIMES as readonly string[]).includes(detected.mime)) {
      throw new ValidationError({ error: 'mime_not_allowed' });
    }
    if (declaredMime !== detected.mime) {
      throw new ValidationError({ error: 'mime_mismatch' });
    }
    actualMime = detected.mime;
  } else {
    // SVG sanitization
    const svgText = buffer.toString('utf-8');
    const clean = DOMPurify.sanitize(svgText, {
      USE_PROFILES: { svg: true, svgFilters: true },
    });
    buffer = Buffer.from(clean, 'utf-8');
  }

  const safe = sanitizeFilename(filename);
  const key = `${FIELD_TO_FOLDER[field]}/${randomUUID()}-${safe}`;
  await storage.put(key, buffer, actualMime);
  return { key };
}

export async function deleteSystemAsset(key: string): Promise<void> {
  await storage.delete(key);
}
```

- [ ] **Step 2: Typecheck.** Run:

```bash
pnpm -w typecheck
```

Expected: passes.

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/server/system-settings/upload.ts
git commit -m "feat(system-settings): upload helper with magic-byte + svg sanitize"
```

---

### Task 1.4: Service unit tests

**Files:**
- Create: `apps/web/src/server/services/system-settings.service.test.ts`

- [ ] **Step 1: Write tests.** Create:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../redis', () => {
  const map = new Map<string, string>();
  return {
    redis: {
      get: vi.fn(async (k: string) => map.get(k) ?? null),
      set: vi.fn(async (k: string, v: string) => { map.set(k, v); return 'OK'; }),
      del: vi.fn(async (k: string) => { map.delete(k); return 1; }),
      publish: vi.fn(async () => 1),
      duplicate: vi.fn(),
    },
  };
});

vi.mock('../auth/acl', () => ({
  enforce: vi.fn(async (roles: string[]) => roles.includes('superadmin')),
}));

vi.mock('../storage', () => ({
  storage: {
    presign: vi.fn(async (key: string) => `https://signed.test/${key}`),
    put: vi.fn(),
    delete: vi.fn(),
    get: vi.fn(),
    exists: vi.fn(),
  },
}));

const findManyMock = vi.fn();
const upsertMock = vi.fn();
const prisma = {
  system_setting: { findMany: findManyMock, findUnique: vi.fn(), upsert: upsertMock },
} as unknown as import('../http/context').RequestContext['prisma'];

const ctx = { prisma } as unknown as import('../http/context').RequestContext;

import {
  getAllSystemSettings,
  putThemes,
  putLanguage,
  putBranding,
} from './system-settings.service';
import { redis } from '../redis';

beforeEach(() => {
  findManyMock.mockReset();
  upsertMock.mockReset();
  vi.mocked(redis.del).mockClear();
  vi.mocked(redis.publish).mockClear();
});

describe('getAllSystemSettings', () => {
  it('returns defaults when no rows exist', async () => {
    findManyMock.mockResolvedValue([]);
    const result = await getAllSystemSettings(ctx);
    expect(result.themes.defaultId).toBe('default');
    expect(result.themes.mode).toBe('light');
    expect(result.language.locale).toBe('es');
    expect(result.login.layout).toBe('split-right');
    expect(result.consent.cardBg).toBe('#ffffff');
  });

  it('resolves storage keys to URLs', async () => {
    findManyMock.mockResolvedValue([
      { key: 'branding_logo_h', value: 'system/logo-h/abc-logo.png' },
    ]);
    const result = await getAllSystemSettings(ctx);
    expect(result.branding.logoH).toBe('https://signed.test/system/logo-h/abc-logo.png');
  });
});

describe('putThemes', () => {
  it('throws when not superadmin', async () => {
    findManyMock.mockResolvedValue([]);
    await expect(
      putThemes(ctx, ['admin'], 'u1', { defaultId: 'ocean', mode: 'dark' }),
    ).rejects.toThrow();
  });

  it('upserts theme keys and invalidates cache', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValue(undefined);
    await putThemes(ctx, ['superadmin'], 'u1', { defaultId: 'ocean', mode: 'dark' });
    expect(upsertMock).toHaveBeenCalledTimes(2);
    expect(redis.del).toHaveBeenCalledWith('system:settings:v1');
    expect(redis.publish).toHaveBeenCalledWith('system_settings:updated', '{}');
    expect(redis.publish).toHaveBeenCalledWith(
      'theme:updated:global',
      expect.stringContaining('"defaultId":"ocean"'),
    );
  });
});

describe('putLanguage', () => {
  it('upserts locale and invalidates i18n', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValue(undefined);
    await putLanguage(ctx, ['superadmin'], 'u1', { locale: 'fr' });
    expect(upsertMock).toHaveBeenCalledWith({
      where: { key: 'default_locale' },
      create: { key: 'default_locale', value: 'fr', updatedBy: 'u1' },
      update: { value: 'fr', updatedBy: 'u1' },
    });
    expect(redis.del).toHaveBeenCalledWith('i18n:default_locale');
  });
});

describe('putBranding', () => {
  it('clears favicon_sizes when faviconKey is null', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValue(undefined);
    await putBranding(ctx, ['superadmin'], 'u1', {
      logoHKey: null, logoVKey: null, faviconKey: null, presetId: null,
    });
    const sizeCall = upsertMock.mock.calls.find(
      (c) => c[0].where.key === 'branding_favicon_sizes',
    );
    expect(sizeCall).toBeDefined();
  });
});
```

- [ ] **Step 2: Run tests.** Run:

```bash
pnpm --filter @ga10/web exec vitest run src/server/services/system-settings.service.test.ts
```

Expected: all pass.

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/server/services/system-settings.service.test.ts
git commit -m "test(system-settings): service unit tests"
```

---

### Task 1.5: Route — `GET /api/admin/system-settings`

**Files:**
- Create: `apps/web/src/app/api/admin/system-settings/route.ts`

- [ ] **Step 1: Write handler.** Create:

```ts
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getAllSystemSettings } from '@/server/services/system-settings.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => json(await getAllSystemSettings(ctx)),
  { roles: ['superadmin'] },
);
```

- [ ] **Step 2: Smoke test.** Run dev server in another shell (`pnpm --filter @ga10/web dev`), then:

```bash
curl -sS -b zn45_token=<superadmin-token> http://localhost:3000/api/admin/system-settings | jq .themes
```

Expected: returns themes block.

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/app/api/admin/system-settings/route.ts
git commit -m "feat(system-settings): GET /api/admin/system-settings"
```

---

### Task 1.6: Route — `PUT /api/admin/system-settings/[section]`

**Files:**
- Create: `apps/web/src/app/api/admin/system-settings/[section]/route.ts`

- [ ] **Step 1: Write handler.** Create:

```ts
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import {
  brandingUpdateSchema,
  consentUpdateSchema,
  languageUpdateSchema,
  loginUpdateSchema,
  themesUpdateSchema,
} from '@/server/http/schemas/system-settings';
import {
  putBranding,
  putConsent,
  putLanguage,
  putLogin,
  putThemes,
} from '@/server/services/system-settings.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SectionParams = { section: string };

export const PUT = withAuth<SectionParams>(
  async ({ req, ctx, claims, params }) => {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    switch (params.section) {
      case 'themes':
        return json({ themes: await putThemes(ctx, claims.roles, claims.sub, themesUpdateSchema.parse(raw)) });
      case 'language':
        return json({ language: await putLanguage(ctx, claims.roles, claims.sub, languageUpdateSchema.parse(raw)) });
      case 'branding':
        return json({ branding: await putBranding(ctx, claims.roles, claims.sub, brandingUpdateSchema.parse(raw)) });
      case 'login':
        return json({ login: await putLogin(ctx, claims.roles, claims.sub, loginUpdateSchema.parse(raw)) });
      case 'consent':
        return json({ consent: await putConsent(ctx, claims.roles, claims.sub, consentUpdateSchema.parse(raw)) });
      default:
        throw new ValidationError('unknown_section');
    }
  },
  { roles: ['superadmin'] },
);
```

- [ ] **Step 2: Typecheck.** Run:

```bash
pnpm -w typecheck
```

Expected: passes.

- [ ] **Step 3: Commit.**

```bash
git add apps/web/src/app/api/admin/system-settings/[section]/route.ts
git commit -m "feat(system-settings): PUT per-section route"
```

---

### Task 1.7: Route — `POST` + `DELETE /api/admin/system-settings/upload`

**Files:**
- Create: `apps/web/src/app/api/admin/system-settings/upload/route.ts`

- [ ] **Step 1: Write handler.** Create:

```ts
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { uploadFieldSchema } from '@/server/http/schemas/system-settings';
import {
  deleteSystemAsset,
  uploadSystemAsset,
} from '@/server/system-settings/upload';
import { enqueueFaviconResize } from '@/server/system-settings/queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx, claims }) => {
    const form = await req.formData();
    const field = uploadFieldSchema.parse(form.get('field'));
    const file = form.get('file');
    if (!(file instanceof File)) throw new ValidationError('file_missing');
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await uploadSystemAsset(field, file.name, buffer, file.type);
    if (field === 'favicon') {
      await enqueueFaviconResize(result.key, claims.sub);
    }
    return json(result);
  },
  { roles: ['superadmin'] },
);

export const DELETE = withAuth(
  async ({ req }) => {
    const key = req.nextUrl.searchParams.get('key');
    if (!key) throw new ValidationError('key_missing');
    await deleteSystemAsset(key);
    return json({ ok: true });
  },
  { roles: ['superadmin'] },
);
```

- [ ] **Step 2: Commit.** (queue module is created in next task — typecheck will fail until then; that's OK)

```bash
git add apps/web/src/app/api/admin/system-settings/upload/route.ts
git commit -m "feat(system-settings): POST/DELETE upload route"
```

---

### Task 1.8: BullMQ producer (web side) — favicon resize enqueue

**Files:**
- Create: `apps/web/src/server/system-settings/queue.ts`

- [ ] **Step 1: Find existing BullMQ producer pattern.** Run:

```bash
grep -rn "new Queue" /home/abel/Documents/tutator-dev/gallium/gallium-10/apps/web/src/server | head -5
```

Note the import (`bullmq`) and connection (`from '../queues/connection'` or similar). Read the matched file briefly.

- [ ] **Step 2: Write enqueueFaviconResize.** Create:

```ts
import { Queue } from 'bullmq';
import { redis } from '../redis';

const queue = new Queue('system-settings', {
  connection: { host: 'redis', port: 6379 },
});

// Replace connection above with the pattern matched in Step 1 if the repo
// already exports a shared connection helper. If `redis` (ioredis) is reusable
// directly, pass `connection: redis` instead.

export interface FaviconResizeJob {
  sourceKey: string;
  userId: string;
}

export async function enqueueFaviconResize(sourceKey: string, userId: string): Promise<void> {
  await queue.add('generate-favicon-sizes', { sourceKey, userId } satisfies FaviconResizeJob, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 100,
  });
}
```

If Step 1 found a shared connection module (e.g. `@/server/queues/connection`), replace the local `connection` literal with the imported `connection` and remove the duplicated `Queue` instantiation in favor of the existing factory.

- [ ] **Step 3: Typecheck.** Run:

```bash
pnpm -w typecheck
```

Expected: passes.

- [ ] **Step 4: Commit.**

```bash
git add apps/web/src/server/system-settings/queue.ts
git commit -m "feat(system-settings): bullmq producer for favicon resize"
```

---

### Task 1.9: Public route — `GET /api/system/branding`

**Files:**
- Create: `apps/web/src/app/api/system/branding/route.ts`

- [ ] **Step 1: Write handler.** Create:

```ts
import { NextResponse } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { getSystemBranding } from '@/server/services/system-settings.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<NextResponse> {
  const ctx = buildContext({ ip: extractIp(req as never) });
  const branding = await getSystemBranding(ctx);
  return NextResponse.json(branding, {
    headers: {
      'Cache-Control': 'public, max-age=300, s-maxage=86400, stale-while-revalidate=600',
    },
  });
}
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/app/api/system/branding/route.ts
git commit -m "feat(system-settings): public GET /api/system/branding"
```

---

### Task 1.10: Public route — `GET /api/system/login-config`

**Files:**
- Create: `apps/web/src/app/api/system/login-config/route.ts`

- [ ] **Step 1: Write handler.** Create:

```ts
import { NextResponse } from 'next/server';
import { buildContext, extractIp } from '@/server/http/context';
import { getSystemLoginConfig } from '@/server/services/system-settings.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<NextResponse> {
  const ctx = buildContext({ ip: extractIp(req as never) });
  const login = await getSystemLoginConfig(ctx);
  return NextResponse.json(login, {
    headers: {
      'Cache-Control': 'public, max-age=300, s-maxage=86400, stale-while-revalidate=600',
    },
  });
}
```

- [ ] **Step 2: Commit.**

```bash
git add apps/web/src/app/api/system/login-config/route.ts
git commit -m "feat(system-settings): public GET /api/system/login-config"
```

---

## WAVE 2 — Worker (favicon resize job)

### Task 2.1: Worker job implementation

**Files:**
- Create: `apps/worker/src/jobs/generate-favicon-sizes.ts`
- Modify: worker bootstrap to register the consumer

- [ ] **Step 1: Inspect existing worker job structure.** Run:

```bash
ls apps/worker/src/jobs/ && grep -rn "new Worker(" apps/worker/src | head -3
```

Note the pattern (e.g. `apps/worker/src/jobs/<name>.ts` exporting a `processor` function and a `register(connection)` function).

- [ ] **Step 2: Write the job.** Create `apps/worker/src/jobs/generate-favicon-sizes.ts`:

```ts
import { Worker, type Job } from 'bullmq';
import sharp from 'sharp';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { prisma } from '../prisma'; // or wherever the worker accesses prisma
import { redis } from '../redis';

const FAVICON_SIZES = [512, 192, 180, 32, 16] as const;

interface JobData { sourceKey: string; userId: string; }

const s3 = new S3Client({
  endpoint: process.env.MINIO_ENDPOINT,
  region: process.env.MINIO_REGION ?? 'us-east-1',
  credentials: {
    accessKeyId: process.env.MINIO_ACCESS_KEY!,
    secretAccessKey: process.env.MINIO_SECRET_KEY!,
  },
  forcePathStyle: true,
});
const BUCKET = process.env.MINIO_BUCKET!;

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

export async function processFaviconResize(job: Job<JobData>): Promise<void> {
  const { sourceKey, userId } = job.data;
  const obj = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: sourceKey }));
  if (!obj.Body) throw new Error('empty_source_body');
  const sourceBuffer = await streamToBuffer(obj.Body as Readable);
  const baseName = sourceKey.split('/').pop()?.replace(/\.[^.]+$/, '') ?? 'favicon';

  const sizes: Record<string, string> = {};
  for (const size of FAVICON_SIZES) {
    const png = await sharp(sourceBuffer).resize(size, size).png().toBuffer();
    const key = `system/favicon/sizes/${size}-${baseName}.png`;
    await s3.send(new PutObjectCommand({
      Bucket: BUCKET, Key: key, Body: png, ContentType: 'image/png',
    }));
    sizes[String(size)] = key;
  }

  await prisma.system_setting.upsert({
    where: { key: 'branding_favicon_sizes' },
    create: { key: 'branding_favicon_sizes', value: sizes, updatedBy: userId },
    update: { value: sizes, updatedBy: userId },
  });
  await redis.del('system:settings:v1').catch(() => null);
  await redis.publish('system_settings:updated', '{}').catch(() => null);
}

export function registerFaviconResizeWorker(connection: { host: string; port: number }): Worker {
  return new Worker<JobData>(
    'system-settings',
    async (job) => {
      if (job.name === 'generate-favicon-sizes') return processFaviconResize(job);
    },
    { connection },
  );
}
```

Adjust imports for `prisma`/`redis` to match the actual worker structure discovered in Step 1.

- [ ] **Step 3: Register worker on bootstrap.** In the worker's main bootstrap file (commonly `apps/worker/src/index.ts`), import and call `registerFaviconResizeWorker(connection)` alongside other registered workers.

- [ ] **Step 4: Typecheck worker.** Run:

```bash
pnpm --filter @ga10/worker exec tsc --noEmit
```

Expected: passes.

- [ ] **Step 5: Commit.**

```bash
git add apps/worker/src/jobs/generate-favicon-sizes.ts apps/worker/src/index.ts
git commit -m "feat(system-settings): worker job generate-favicon-sizes"
```

---

### Task 2.2: Worker job test (Vitest)

**Files:**
- Create: `apps/worker/src/jobs/generate-favicon-sizes.test.ts`

- [ ] **Step 1: Write test.** Create:

```ts
import { describe, it, expect, vi } from 'vitest';
import { processFaviconResize } from './generate-favicon-sizes';
import type { Job } from 'bullmq';

vi.mock('@aws-sdk/client-s3', () => {
  const putCalls: unknown[] = [];
  const sharpInput = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); // minimal PNG header for mock
  return {
    S3Client: class {
      send(cmd: { constructor: { name: string } }) {
        if (cmd.constructor.name === 'GetObjectCommand') {
          const { Readable } = require('node:stream');
          return Promise.resolve({ Body: Readable.from([sharpInput]) });
        }
        if (cmd.constructor.name === 'PutObjectCommand') {
          putCalls.push(cmd);
          return Promise.resolve({});
        }
        return Promise.resolve({});
      }
    },
    GetObjectCommand: class { constructor(public input: unknown) {} },
    PutObjectCommand: class { constructor(public input: unknown) {} },
    DeleteObjectCommand: class { constructor(public input: unknown) {} },
    _putCalls: putCalls,
  };
});

vi.mock('sharp', () => ({
  default: () => ({
    resize: () => ({ png: () => ({ toBuffer: async () => Buffer.from([0]) }) }),
  }),
}));

const upsertMock = vi.fn();
vi.mock('../prisma', () => ({ prisma: { system_setting: { upsert: upsertMock } } }));
vi.mock('../redis', () => ({
  redis: { del: vi.fn(async () => 1), publish: vi.fn(async () => 1) },
}));

describe('processFaviconResize', () => {
  it('uploads 5 sizes and writes branding_favicon_sizes', async () => {
    const job = { data: { sourceKey: 'system/favicon/abc-fav.png', userId: 'u1' } } as Job;
    await processFaviconResize(job);
    expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({
      where: { key: 'branding_favicon_sizes' },
    }));
    const value = upsertMock.mock.calls[0][0].create.value as Record<string, string>;
    expect(Object.keys(value).sort()).toEqual(['16', '180', '192', '32', '512']);
  });
});
```

- [ ] **Step 2: Run.** Run:

```bash
pnpm --filter @ga10/worker exec vitest run src/jobs/generate-favicon-sizes.test.ts
```

Expected: passes.

- [ ] **Step 3: Commit.**

```bash
git add apps/worker/src/jobs/generate-favicon-sizes.test.ts
git commit -m "test(system-settings): worker favicon resize job"
```

---

## WAVE 3 — UI Shell & Shared Components

(Plan continues in `2026-05-28-system-settings-part2.md` — see Wave 3+ section for tab implementations, consumption rewiring, i18n, legacy cleanup, E2E tests, verification.)
