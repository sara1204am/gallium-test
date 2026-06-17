import { test, expect } from '@playwright/test';

/** Smoke test: each main route should load without a crash screen. */

const ROUTES = [
  { path: '/', label: 'Dashboard' },
  { path: '/beneficiaries', label: 'Beneficiaries' },
  { path: '/admin/offices', label: 'Offices' },
  { path: '/admin/catalogs', label: 'Catalogs' },
  { path: '/dms', label: 'DMS' },
  { path: '/admin/standalone-forms', label: 'Forms' },
  { path: '/reports', label: 'Reports' },
  { path: '/library', label: 'Library' },
  { path: '/address-book', label: 'Address Book' },
  { path: '/admin/users', label: 'Admin Users' },
  { path: '/admin/alerts', label: 'Admin Alerts' },
  { path: '/admin/consent', label: 'Admin Consent' },
  { path: '/admin/logs', label: 'Admin Logs' },
  { path: '/admin/import', label: 'Admin Import' },
  { path: '/admin/anonymizer', label: 'Admin Anonymizer' },
  { path: '/admin/queues', label: 'Admin Queues' },
  { path: '/settings/profile', label: 'Settings' },
  { path: '/notifications', label: 'Notifications' },
  { path: '/ai', label: 'AI Agent' },
];

for (const { path, label } of ROUTES) {
  test(`${label} (${path}) loads without crash`, async ({ page }) => {
    await page.goto(path);
    // No 500/crash page — the page should not show a raw error boundary message
    await expect(page.getByText(/Application error|Unhandled Runtime Error/i)).not.toBeVisible();
    // The sidebar nav should always be visible as the AppShell renders it
    await expect(page.locator('aside, nav').first()).toBeVisible();
  });
}
