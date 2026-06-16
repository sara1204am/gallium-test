import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { verifyAccessToken } from '@/server/auth/jwt';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { buildContext } from '@/server/http/context';
import { getItem } from '@/server/services/library.service';
import { env } from '@/server/env';
import { LibraryItemClient } from '@/components/library/LibraryItemClient';

export default async function LibraryItemPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAMES.access)?.value ?? '';
  let claims: Awaited<ReturnType<typeof verifyAccessToken>> | undefined;
  try {
    claims = await verifyAccessToken(token);
  } catch {
    // handled by error.tsx
  }

  if (!claims) {
    throw new Error('unauthorized');
  }

  const ctx = buildContext({ ip: '' });
  ctx.user = { id: claims.sub, email: claims.email, roles: claims.roles, officeIds: claims.officeIds };

  try {
    const item = await getItem(ctx, claims.roles, params.id);
    const featureAIPanel = env.FEATURE_LIBRARY_AI_PANEL;
    const featureOfflineAccess = env.FEATURE_LIBRARY_OFFLINE_ACCESS;

    // Pass the raw server DTO to the client. The client wrapper ensures we use TanStack Query
    // for subsequent updates (like replacing or editing the item).
    // AI: any allowed because the server LibraryItemFullDto and the client LibraryItem
    // are deliberately decoupled across the server/client boundary (server code must not
    // import client types); the serialized DTO is structurally compatible at runtime.
    return <LibraryItemClient initialData={item as any} featureAIPanel={featureAIPanel} featureOfflineAccess={featureOfflineAccess} roles={claims.roles} />;
  } catch (err) {
    if (err instanceof Error && (err.name === 'NotFoundError' || (err as { code?: string }).code === 'library_not_found')) {
      notFound();
    }
    throw err; // Let the nearest error boundary handle it
  }
}
