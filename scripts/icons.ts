import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

/** Renders scripts/icon.svg to the PNG sizes Chrome wants. Run again after changing the SVG. */
const svg = await readFile('scripts/icon.svg', 'utf8');
const executablePath = process.env.PERCH_CHROMIUM;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const page = await browser.newPage();
await mkdir('static/icons', { recursive: true });

for (const size of [16, 32, 48, 128]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${svg}`);
  await page.screenshot({ path: `static/icons/${size}.png`, omitBackground: true });
}
await browser.close();
