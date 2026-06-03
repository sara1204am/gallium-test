import { ROLES } from '@ga10/shared';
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
  { roles: [ROLES.SUPER_ADMIN] },
);
