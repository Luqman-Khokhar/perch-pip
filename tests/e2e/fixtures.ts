import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import type { BrowserContext, Page, Worker } from '@playwright/test';
import { test as base, chromium, expect } from '@playwright/test';
import { MEDIA_DIR } from './media.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
};

export const SITE = 'https://www.crunchyroll.com';
/** A supported site without rules of its own, so only the generic ones apply. */
export const PLAIN_SITE = 'https://www.hidive.com';

interface Fixtures {
  context: BrowserContext;
  worker: Worker;
  page: Page;
}

/** Chrome with the built extension. Requests to the site are answered from tests/e2e/site. */
export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads fixture names from this pattern
  context: async ({}, use) => {
    const extension = resolve('dist');
    const executablePath = process.env.PERCH_CHROMIUM;
    const context = await chromium.launchPersistentContext('', {
      ...(executablePath && { executablePath }),
      headless: false,
      viewport: null,
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        '--autoplay-policy=no-user-gesture-required',
        '--mute-audio',
      ],
    });
    await context.route(/^https:\/\/(www\.hidive|(www|static)\.crunchyroll)\.com\//, async (route) => {
      const { pathname } = new URL(route.request().url());
      const path = pathname.startsWith('/media/')
        ? `${MEDIA_DIR}/${pathname.slice(7)}`
        : `tests/e2e/site${pathname}`;
      const body = await readFile(path).catch(() => null);
      if (!body) return route.fulfill({ status: 404 });
      return route.fulfill({ body, contentType: TYPES[extname(path)] ?? 'text/plain' });
    });
    await use(context);
    await context.close();
  },
  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')));
  },
  page: async ({ context, worker }, use) => {
    // Installing opens the settings page. Wait for it so it cannot steal focus later.
    const settingsUrl = new URL('options.html', worker.url()).href;
    const findSettings = (): Page | undefined =>
      context.pages().find((page) => page.url() === settingsUrl);
    await expect.poll(() => findSettings() !== undefined).toBe(true);
    const page = await context.newPage();
    await findSettings()?.close();
    await page.bringToFront();
    await use(page);
  },
});

/** A real key press through the X server. Only this gives the extension a genuine user gesture. */
export function pressKeys(keys: string): void {
  execFileSync('xdotool', ['key', '--clearmodifiers', keys]);
}

export const pressShortcut = (): void => pressKeys('alt+p');

/** Presses the shortcut and returns the floating window, which Playwright sees as a page. */
export async function openWindow(page: Page): Promise<Page> {
  const opened = page.context().waitForEvent('page');
  pressShortcut();
  const pip = await opened;
  await pip.locator('.player video').waitFor({ state: 'attached' });
  return pip;
}

export async function openEpisode(page: Page, query = '', site = SITE): Promise<void> {
  await page.goto(`${site}/watch.html${query}`);
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video !== null && video.currentTime > 0.5;
  });
  await page.bringToFront();
}
