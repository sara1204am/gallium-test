import { ROLES } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import {
  brandingUpdateSchema,
  languageUpdateSchema,
  localizationUpdateSchema,
  loginUpdateSchema,
  performanceUpdateSchema,
  portalUpdateSchema,
  searchUpdateSchema,
  themesUpdateSchema,
  uploadsUpdateSchema,
  uxUpdateSchema,
} from '@/server/http/schemas/system-settings';
import {
  putBranding,
  putLanguage,
  putLogin,
  putPortal,
  putRuntimeSection,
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
      case 'portal':
        return json({ portal: await putPortal(ctx, claims.roles, claims.sub, portalUpdateSchema.parse(raw)) });
      case 'uploads':
        return json({ uploads: await putRuntimeSection(ctx, claims.roles, claims.sub, 'uploads', uploadsUpdateSchema.parse(raw)) });
      case 'search':
        return json({ search: await putRuntimeSection(ctx, claims.roles, claims.sub, 'search', searchUpdateSchema.parse(raw)) });
      case 'ux':
        return json({ ux: await putRuntimeSection(ctx, claims.roles, claims.sub, 'ux', uxUpdateSchema.parse(raw)) });
      case 'performance':
        return json({ performance: await putRuntimeSection(ctx, claims.roles, claims.sub, 'performance', performanceUpdateSchema.parse(raw)) });
      case 'localization':
        return json({ localization: await putRuntimeSection(ctx, claims.roles, claims.sub, 'localization', localizationUpdateSchema.parse(raw)) });
      default:
        throw new ValidationError('unknown_section');
    }
  },
  { roles: [ROLES.SUPER_ADMIN] },
);
