// Shared Chromium for the worker's PDF jobs.
//
// Launching Chromium costs ~0.3–1s; doing it once per job dominated small-report
// generation time. This keeps ONE browser warm and reuses it across jobs (a
// fresh `page` per job, closed after). If Chromium dies (crash, OOM, external
// kill) the cached instance is dropped so the next call relaunches, and
// withPage() retries once on a dead browser so a single death doesn't fail a job.
import puppeteer, { type Browser, type Page } from 'puppeteer';
import { env } from './env';
import { logger } from './logger';

let browserPromise: Promise<Browser> | null = null;

async function launch(): Promise<Browser> {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
    executablePath: env.CHROMIUM_PATH,
    timeout: env.REPORT_JOB_TIMEOUT_MS,
  });
  // If Chromium goes away (crash, OOM, external kill), drop the cached instance
  // so the next getBrowser() relaunches instead of handing back a dead browser.
  browser.on('disconnected', () => {
    logger.warn('chromium: shared browser disconnected — will relaunch on next use');
    browserPromise = null;
  });
  logger.info('chromium: launched shared browser');
  return browser;
}

/** Lazily launch (once) and reuse a shared Chromium across jobs. */
export async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = launch().catch((err) => {
      browserPromise = null; // never cache a failed launch
      throw err;
    });
  }
  return browserPromise;
}

/**
 * Run `fn` with a fresh page on the shared browser, always closing the page.
 * Retries once with a relaunch if the browser turns out to be dead (a crash
 * between jobs); genuine render errors are rethrown without retry.
 */
export async function withPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const browser = await getBrowser();
    let page: Page | undefined;
    try {
      page = await browser.newPage();
      return await fn(page);
    } catch (err) {
      lastErr = err;
      // Only retry when the browser itself is gone; a render error rethrows.
      if (!browser.connected) {
        browserPromise = null;
        logger.warn({ err }, 'chromium: job failed on a dead browser — relaunching and retrying once');
        continue; // the finally below closes the page (if any) before retrying
      }
      throw err;
    } finally {
      if (page) await page.close().catch(() => undefined);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('chromium: withPage failed after retry');
}

/** Close the shared browser (graceful shutdown). Safe to call when none exists. */
export async function closeBrowser(): Promise<void> {
  const current = browserPromise;
  browserPromise = null;
  if (!current) return;
  try {
    await (await current).close();
    logger.info('chromium: closed shared browser');
  } catch {
    /* already gone */
  }
}
