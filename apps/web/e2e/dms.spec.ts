import { test, expect } from '@playwright/test';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Requires full local stack: docker compose up -d (MinIO must be healthy for uploads).

test('upload a document and see it appear in the list', async ({ page }) => {
  await page.goto('/dms');

  // Show the upload panel.
  await page.getByRole('button', { name: 'Upload document' }).click();

  // Playwright can set files on a hidden input without needing to trigger the file picker.
  const fixturePath = path.join(__dirname, 'fixtures/sample.txt');
  await page.locator('input[type="file"]').setInputFiles(fixturePath);

  // After the XHR upload → markUploaded → list refresh, the filename appears in the table.
  await expect(page.getByText('sample.txt')).toBeVisible({ timeout: 20_000 });
});

test('DMS list loads for authenticated user', async ({ page }) => {
  await page.goto('/dms');
  // The toolbar is always present even with zero documents.
  await expect(page.getByRole('button', { name: /Upload document|Hide upload/ })).toBeVisible();
});
