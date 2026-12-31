import type { Page, Worker } from '@playwright/test';
import { expect } from '@playwright/test';
import { PLAIN_SITE, SITE, openEpisode, openWindow, pressShortcut, test } from './fixtures.ts';

const timeOf = (page: Page): Promise<number> =>
  page.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime);
const isPaused = (page: Page): Promise<boolean> =>
  page.locator('video').evaluate((video: HTMLVideoElement) => video.paused);
const saveSettings = (worker: Worker, settings: Record<string, unknown>): Promise<void> =>
  worker.evaluate((values) => chrome.storage.sync.set(values), settings);

/** Serves a page made for one test. */
async function openPage(page: Page, body: string): Promise<void> {
  await page.route('**/custom.html', (route) => route.fulfill({ contentType: 'text/html', body }));
  await page.goto(`${SITE}/custom.html`);
  await page.waitForFunction(() => (document.querySelector('video')?.currentTime ?? 0) > 0.3);
  await page.bringToFront();
}

test('shortcut opens the window, playback goes on, shortcut closes it', async ({ page }) => {
  await openEpisode(page);
  const pip = await openWindow(page);

  const before = await timeOf(pip);
  expect(before).toBeGreaterThan(0.5);
  await expect.poll(() => timeOf(pip)).toBeGreaterThan(before + 1);
  await expect(pip).toHaveTitle('Test Show - Episode 1');
  await expect(page.locator('[data-perch="placeholder"]')).toBeVisible();
  expect(await pip.evaluate(() => [innerWidth, innerHeight])).toEqual([480, 270]);

  await page.bringToFront();
  pressShortcut();
  await expect(page.locator('.player > video')).toBeVisible();
  await expect(page.locator('[data-perch="placeholder"]')).toHaveCount(0);
  expect(pip.isClosed()).toBe(true);
  expect(await isPaused(page)).toBe(false);
});

test('encrypted video keeps playing after the move', async ({ page }) => {
  await openEpisode(page, '?source=drm');
  const pip = await openWindow(page);
  const frames = (): Promise<number> =>
    pip.locator('video').evaluate((video: HTMLVideoElement) => video.getVideoPlaybackQuality().totalVideoFrames);
  const before = await frames();
  await expect.poll(frames).toBeGreaterThan(before + 24);
  expect(await pip.locator('video').evaluate((video: HTMLVideoElement) => [video.error, video.mediaKeys !== null])).toEqual([null, true]);
});

test('mirrors the unnamed caption list on Crunchyroll', async ({ page }) => {
  await openEpisode(page, '?captions=list');
  const pip = await openWindow(page);
  await expect(pip.locator('.captions p')).toHaveText([/^Line \d+$/, 'second row']);
  const first = await pip.locator('.captions').textContent();
  await expect(pip.locator('.captions')).not.toHaveText(first ?? '');
});

test('replays the last caption line, by key and by button', async ({ page }) => {
  await openEpisode(page, '?captions=list');
  const pip = await openWindow(page);
  await expect.poll(() => timeOf(pip)).toBeGreaterThan(6);
  await pip.keyboard.press('Space');
  const start = await timeOf(pip);

  // The page shows a new line every second, so the last full one began one to two seconds ago.
  await pip.keyboard.press('r');
  await expect(pip.locator('.hud')).toHaveText('Last line');
  await expect.poll(() => timeOf(pip)).toBeLessThan(start - 1.3);
  const once = await timeOf(pip);
  expect(once).toBeGreaterThan(start - 3);

  await pip.mouse.move(200, 100);
  await pip.getByRole('button', { name: 'Replay last line' }).click();
  await expect.poll(() => timeOf(pip)).toBeLessThan(once - 0.9);
  expect(await timeOf(pip)).toBeGreaterThan(once - 3);
});

test('replay goes back five seconds when captions cannot be read', async ({ page }) => {
  await openEpisode(page, '?captions=canvas');
  const pip = await openWindow(page);
  await pip.keyboard.press('Space');
  await pip.keyboard.press('ArrowRight');
  await expect.poll(() => timeOf(pip)).toBeGreaterThan(10);
  const start = await timeOf(pip);
  await pip.keyboard.press('r');
  await expect.poll(() => timeOf(pip)).toBeCloseTo(start - 5, 0);
});

test('mirrors captions drawn as elements', async ({ page }) => {
  await openEpisode(page, '?captions=dom', PLAIN_SITE);
  const pip = await openWindow(page);
  await expect(pip.locator('.captions p')).toHaveText([/^Line \d+$/, 'second row']);
  const first = await pip.locator('.captions').textContent();
  await expect(pip.locator('.captions')).not.toHaveText(first ?? '');

  await pip.keyboard.press('c');
  await expect(pip.locator('.captions')).toBeHidden();
});

test('mirrors native text tracks once', async ({ page }) => {
  await openEpisode(page, '?captions=track');
  const pip = await openWindow(page);
  await expect(pip.locator('.captions p')).toHaveText([/^Cue \d+$/]);
});

test('mirrors captions painted on a canvas', async ({ page }) => {
  await openEpisode(page, '?captions=canvas');
  const pip = await openWindow(page);
  const colour = (): Promise<string> =>
    pip.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
      // The middle of the block that watch.js paints, as a share of the picture.
      const { width, height } = canvas;
      const pixel = canvas.getContext('2d')?.getImageData(width * 0.5, height * 0.87, 1, 1).data ?? [];
      return [...pixel].join(' ');
    });
  await expect.poll(colour).toBe('255 0 255 255');
  await expect.poll(colour).toBe('0 255 255 255');
});

test('controls and keys drive the video', async ({ page }) => {
  await openEpisode(page);
  const pip = await openWindow(page);
  const video = pip.locator('video');

  await pip.mouse.move(200, 100);
  await pip.getByRole('button', { name: 'Pause' }).click();
  expect(await isPaused(pip)).toBe(true);

  const start = await timeOf(pip);
  await pip.getByRole('button', { name: 'Forward 10 seconds' }).click();
  await expect.poll(() => timeOf(pip)).toBeCloseTo(start + 10, 0);
  await pip.keyboard.press('ArrowLeft');
  await expect.poll(() => timeOf(pip)).toBeCloseTo(start, 0);
  await pip.keyboard.press('5');
  await expect.poll(() => timeOf(pip)).toBeCloseTo(45, 0);

  const bar = await pip.getByRole('slider', { name: 'Seek' }).boundingBox();
  if (!bar) throw new Error('no seek bar');
  await pip.mouse.click(bar.x + bar.width / 4, bar.y + bar.height / 2);
  await expect.poll(() => timeOf(pip)).toBeCloseTo(22.5, 0);

  await pip.keyboard.press('m');
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
  await pip.keyboard.press('>');
  expect(await video.evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(1.25);
  await expect(pip.getByLabel('Speed')).toHaveValue('1.25');

  // The mouse was last used on a button. Space must still mean play.
  await pip.keyboard.press('Space');
  await expect.poll(() => isPaused(pip)).toBe(false);
});

test('skip intro shows up in the window and presses the button on the page', async ({ page }) => {
  await openEpisode(page);
  const pip = await openWindow(page);
  await pip.getByRole('button', { name: 'Skip intro' }).click();
  await expect.poll(() => timeOf(pip)).toBeGreaterThan(39);
  await expect(pip.getByRole('button', { name: 'Skip intro' })).toBeHidden();
});

test('skips the intro by itself when asked to', async ({ page, worker }) => {
  await saveSettings(worker, { autoSkip: true });
  await openEpisode(page);
  await openWindow(page);
  await expect.poll(() => page.evaluate('skipPresses')).toBe(1);
});

test('next episode carries on in the same window', async ({ page }) => {
  await openEpisode(page, '?captions=list');
  const pip = await openWindow(page);
  await pip.mouse.move(200, 100);
  await pip.getByRole('button', { name: 'Next episode' }).click();
  await expect(pip.locator('video#episode-2')).toBeAttached();
  await expect.poll(() => timeOf(pip)).toBeGreaterThan(0.5);
  await expect(pip.locator('video')).toHaveCount(1);
  await expect(pip.locator('.captions p').first()).toHaveText(/^Line/);
  await expect(pip).toHaveTitle('Test Show - Episode 2');
  await expect(page.locator('[data-perch="placeholder"]')).toHaveCount(1);
});

test('keeps the page layout and ignores text around the player', async ({ page }) => {
  await openPage(
    page,
    `<article>
      <div id="wrap" style="position:relative;width:640px"><video src="/media/clip.mp4" style="display:block;width:100%" autoplay></video></div>
      <p class="photo-caption">A photo caption below the video</p>
    </article>`,
  );
  const height = (): Promise<number> => page.locator('#wrap').evaluate((wrap: HTMLElement) => wrap.offsetHeight);
  const before = await height();
  const pip = await openWindow(page);
  expect(await height()).toBe(before);
  await pip.waitForTimeout(1200);
  await expect(pip.locator('.captions p')).toHaveCount(0);
});

test('browsing the site does not swap in a preview', async ({ page }) => {
  await openEpisode(page);
  const pip = await openWindow(page);
  await page.evaluate(() => {
    const preview = Object.assign(document.createElement('video'), { src: '/media/clip.mp4', muted: true, width: 960 });
    document.getElementById('app')?.replaceChildren(preview);
    void preview.play();
  });
  await pip.waitForTimeout(2000);
  await expect(pip.locator('video#episode-1')).toBeAttached();
  expect(await isPaused(pip)).toBe(false);
});

test('clears painted captions when the site turns them off', async ({ page }) => {
  await openEpisode(page, '?captions=canvas');
  const pip = await openWindow(page);
  const isEmpty = (): Promise<boolean> =>
    pip.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
      return !pixels.some((value) => value > 0);
    });
  await expect.poll(isEmpty).toBe(false);
  await page.locator('.player canvas').evaluate((canvas: HTMLCanvasElement) => (canvas.style.display = 'none'));
  await expect.poll(isEmpty).toBe(true);
});

test('arrow keys seek again after the mouse used the volume slider', async ({ page }) => {
  await openEpisode(page);
  const pip = await openWindow(page);
  await pip.mouse.move(200, 100);
  const slider = await pip.getByRole('slider', { name: 'Volume' }).boundingBox();
  if (!slider) throw new Error('no volume slider');
  await pip.mouse.click(slider.x + slider.width / 2, slider.y + slider.height / 2);
  const volume = (): Promise<number> => pip.locator('video').evaluate((v: HTMLVideoElement) => v.volume);
  await expect.poll(volume).toBeCloseTo(0.5, 1);
  const start = await timeOf(pip);
  await pip.keyboard.press('ArrowRight');
  await expect.poll(() => timeOf(pip)).toBeGreaterThan(start + 9);
  expect(await volume()).toBeCloseTo(0.5, 1);
});

test('an embedded player gets the classic window', async ({ page }) => {
  await page.goto(`${SITE}/embed.html`);
  const frame = page.frame({ url: /static\.crunchyroll\.com/ });
  if (!frame) throw new Error('no frame');
  await frame.waitForFunction(() => (document.querySelector('video')?.currentTime ?? 0) > 0.5);
  await page.bringToFront();
  const inClassic = (): Promise<boolean> => frame.evaluate(() => document.pictureInPictureElement !== null);

  pressShortcut();
  await expect.poll(inClassic).toBe(true);
  pressShortcut();
  await expect.poll(inClassic).toBe(false);
});

test('the button on the video opens and closes the window', async ({ page }) => {
  await openEpisode(page);
  const box = await page.locator('.player').boundingBox();
  if (!box) throw new Error('no player');
  const button = { x: box.x + box.width - 34, y: box.y + box.height / 2 };

  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.move(box.x + 120, box.y + 120);
  await expect(page.locator('[data-perch="launcher"]')).toBeVisible();
  const opened = page.context().waitForEvent('page');
  await page.mouse.click(button.x, button.y);
  const pip = await opened;
  await pip.locator('video').waitFor({ state: 'attached' });

  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.move(box.x + 120, box.y + 120);
  await expect(page.locator('[data-perch="launcher"]')).toBeVisible();
  await page.mouse.click(button.x, button.y);
  await expect(page.locator('.player > video')).toBeVisible();
});

test('classic can be chosen in the settings', async ({ page, worker }) => {
  await saveSettings(worker, { windowStyle: 'classic' });
  await openEpisode(page);
  pressShortcut();
  await expect.poll(() => page.evaluate(() => document.pictureInPictureElement !== null)).toBe(true);
});

test('finds a video inside a closed shadow root', async ({ page }) => {
  const body = `<svg><circle r="4" /></svg><div id="host"></div><script>
    const shadow = document.getElementById('host').attachShadow({ mode: 'closed' });
    const video = Object.assign(document.createElement('video'), { src: '/media/clip.mp4', width: 640, height: 360 });
    shadow.append(video);
    void video.play();
    video.addEventListener('timeupdate', () => (document.title = 'Playing'));
  </script>`;
  await page.route('**/shadow.html', (route) => route.fulfill({ contentType: 'text/html', body }));
  await page.goto(`${SITE}/shadow.html`);
  await expect(page).toHaveTitle('Playing');
  const pip = await openWindow(page);
  const before = await timeOf(pip);
  await expect.poll(() => timeOf(pip)).toBeGreaterThan(before + 0.5);
});

test('says so when a page has no video', async ({ page }) => {
  await page.route('**/empty.html', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Nothing</h1>' }));
  await page.goto(`${SITE}/empty.html`);
  await page.bringToFront();
  // The page is ready so fast that Chrome may still miss the first key press.
  await expect(async () => {
    pressShortcut();
    await expect(page.locator('[data-perch="toast"]')).toBeVisible({ timeout: 1000 });
  }).toPass();
});

test('settings save and apply', async ({ page, worker }) => {
  await page.goto(new URL('options.html', worker.url()).href);
  await page.getByRole('radio', { name: '30 s' }).check();
  await page.getByRole('switch', { name: 'Skip intros and recaps' }).check();
  await expect
    .poll(() => worker.evaluate(() => chrome.storage.sync.get()))
    .toMatchObject({ seekStep: 30, autoSkip: true, launcher: true, windowStyle: 'enhanced' });
  await page.reload();
  await expect(page.getByRole('radio', { name: '30 s' })).toBeChecked();
});
