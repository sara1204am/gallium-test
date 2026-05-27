import { prisma } from '@/server/prisma';
import { TabsBar } from './_components/TabsBar';
import { BootstrapGate } from './_components/BootstrapGate';

export const metadata = {
  title: 'Translation Manager',
};

// Always render fresh — the bootstrap gate flag is the source of truth and
// flips during seeding.
export const dynamic = 'force-dynamic';

/**
 * Translation Manager root page. Server-rendered shell:
 *   1. Bootstrap-gate check against `translation_module_settings.bootstrapCompleted`.
 *      If false, render a full-page spinner (covers the very first deploy where
 *      `scripts/seed-i18n.ts` hasn't run yet).
 *   2. Otherwise: sticky toolbar placeholder (filled in Phase 2 by
 *      `TranslationsToolbar`), sticky `TabsBar`, content area placeholder.
 */
export default async function TranslationsPage() {
  const settings = await prisma.translation_module_settings.findUnique({
    where: { id: 'singleton' },
    select: { bootstrapCompleted: true },
  });

  if (!settings?.bootstrapCompleted) {
    return <BootstrapGate />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      {/* Sticky toolbar wrapper — Phase 2 mounts <TranslationsToolbar /> here. */}
      <div
        style={{
          background: '#fff',
          borderBottom: '1px solid var(--tm-border)',
          padding: '12px 20px',
          position: 'sticky',
          top: 0,
          zIndex: 40,
        }}
      >
        <div
          style={{
            fontSize: 12,
            color: 'var(--tm-text-3)',
            fontFamily: 'var(--tm-font)',
          }}
        >
          Toolbar placeholder (Phase 2)
        </div>
      </div>

      <TabsBar />

      <div
        style={{
          padding: 40,
          color: 'var(--tm-text-3)',
          fontFamily: 'var(--tm-font)',
          fontSize: 14,
          textAlign: 'center',
        }}
      >
        Coming in Phase 2
      </div>
    </div>
  );
}
