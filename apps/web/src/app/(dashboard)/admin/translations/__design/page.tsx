import { notFound } from 'next/navigation';

export default async function DesignVariationsPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }

  const { VarDrawer, VarColumns, VarSplit } = await import('../_components/VariationsShowcase');

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--tm-bg)',
        padding: '24px',
      }}
    >
      <div style={{ maxWidth: 1400, margin: '0 auto' }}>
        <header style={{ marginBottom: 32, paddingBottom: 20, borderBottom: '1px solid var(--tm-border)' }}>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--tm-text)', margin: '0 0 8px' }}>
            Translation Manager — Variations Showcase
          </h1>
          <p style={{ fontSize: 14, color: 'var(--tm-text-2)', margin: 0 }}>
            Dev-only comparison canvas for the three edit-panel variants. These are static
            presentation mocks, not functional components.
          </p>
        </header>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
          <section>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--tm-text)', margin: '0 0 16px' }}>
              A · Right drawer (current shipped variant)
            </h2>
            <div
              style={{
                width: '100%',
                maxWidth: 480,
                height: 520,
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid var(--tm-border)',
                boxShadow: 'var(--tm-sh-lg)',
              }}
            >
              <VarDrawer />
            </div>
          </section>

          <section>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--tm-text)', margin: '0 0 16px' }}>
              B · All-languages columns
            </h2>
            <div
              style={{
                width: '100%',
                maxWidth: 720,
                height: 480,
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid var(--tm-border)',
                boxShadow: 'var(--tm-sh-lg)',
              }}
            >
              <VarColumns />
            </div>
          </section>

          <section>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--tm-text)', margin: '0 0 16px' }}>
              C · Split workspace
            </h2>
            <div
              style={{
                width: '100%',
                maxWidth: 900,
                height: 420,
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid var(--tm-border)',
                boxShadow: 'var(--tm-sh-lg)',
              }}
            >
              <VarSplit />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
