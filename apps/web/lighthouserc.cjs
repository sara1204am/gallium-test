// Lighthouse CI budgets for the DataBrowser redesign (Spec B QI5 / §9.4).
// Gates LCP < 2.0s, TBT < 200ms, CLS < 0.1 on the most-used mount
// (/beneficiaries), plus a script-transfer budget approximating the
// initial-JS ≤ 200 KB gz target. Run: `npx lhci autorun`.
module.exports = {
  ci: {
    collect: {
      // Collect against an already-running production build by default; CI can
      // override with `staticDistDir` or a started server.
      url: [`${process.env.LHCI_BASE_URL ?? 'http://localhost:3000'}/beneficiaries`],
      numberOfRuns: 3,
      settings: { preset: 'desktop' },
    },
    assert: {
      assertions: {
        'largest-contentful-paint': ['error', { maxNumericValue: 2000 }],
        'total-blocking-time': ['error', { maxNumericValue: 200 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        // ~200 KB gz ≈ ~200000 transfer bytes for script (rough proxy budget).
        'resource-summary:script:size': ['warn', { maxNumericValue: 200_000 }],
      },
    },
    upload: { target: 'temporary-public-storage' },
  },
};
