# Welcome module (first-run wizard)

Centered, full-viewport onboarding wizard shown after first login: capture
display name, choose UI language, optionally pick an office (only when the user
belongs to >1), then finish.

## Layout

```
welcome/
├── page.tsx          Server shell — centers <WelcomeWizard> in the viewport
└── welcome-wizard.tsx  Client wizard. Loads me(); steps:
                       profile → language → [office?] → done. Saves via
                       updateProfile / setPreference / setLocaleCookie /
                       completeWelcome, then refetches ['me'] and routes on.
```

Client APIs: `me` (`lib/api/auth.ts`), `updateProfile` / `setPreference` /
`completeWelcome` (`lib/api/user.ts`), `setLocaleCookie`
(`lib/actions/locale.ts`).

## Backend

- No dedicated service/repository/Prisma model owned by this route — it composes
  existing user profile/preference + completion endpoints under `/api/user/**`
  (and the auth `me` endpoint).

## Conventions

- No `AppDialog` — it's a standalone full-page wizard, not a modal.
- i18n: `useTranslations('welcome')` (step titles/subs, validation messages).
- The office step is conditional on `user.officeIds.length > 1`; keep step
  indexing dynamic (`STEPS` is built conditionally).
- Supported UI languages are the hardcoded `LANGUAGES` list (es/en/fr/pt/de/it/ar).
