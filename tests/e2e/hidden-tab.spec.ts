import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { pressShortcut } from './fixtures.ts';
import { MEDIA_DIR } from './media.ts';

/**
 * Playwright keeps every tab "visible", so it cannot show what happens in a background tab. This
 * test starts Chromium by itself and only asks the page questions over the debugging protocol.
 */
interface Target {
  id: string;
  type: string;
  url: string;
  webSocketDebuggerUrl: string;
}

let browser: ChildProcess;
let debugUrl: string;

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const path = pathname.startsWith('/media/')
    ? `${MEDIA_DIR}/${pathname.slice(7)}`
    : `tests/e2e/site${pathname}`;
  try {
    const body = readFileSync(path);
    if (path.endsWith('.html')) response.setHeader('content-type', 'text/html');
    if (path.endsWith('.js')) response.setHeader('content-type', 'text/javascript');
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});

// eslint-disable-next-line no-empty-pattern -- Playwright reads fixture names from this pattern
test.beforeEach(async ({}, testInfo) => {
  await new Promise<void>((done) => server.listen(0, done));
  const { port } = server.address() as AddressInfo;
  const extension = resolve('dist');
  browser = spawn(process.env.PERCH_CHROMIUM ?? chromium.executablePath(), [
    `--user-data-dir=${testInfo.outputPath('profile')}`,
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
    '--remote-debugging-port=0',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--mute-audio',
    `http://localhost:${port}/watch.html?captions=canvas`,
  ]);
  debugUrl = await new Promise((done) => {
    browser.stderr?.on('data', (chunk: Buffer) => {
      const match = /ws:\/\/([^/]+)\//.exec(chunk.toString());
      if (match?.[1]) done(`http://${match[1]}`);
    });
  });
});

test.afterEach(async () => {
  const exited = new Promise((done) => browser.once('exit', done));
  browser.kill();
  await exited;
  server.close();});

async function findTarget(file: string): Promise<Target> {
  let target: Target | undefined;
  await expect
    .poll(async () => {
      const targets = (await (await fetch(`${debugUrl}/json/list`)).json()) as Target[];
      target = targets.find(({ type, url }) => type === 'page' && url.endsWith(file));
      return target !== undefined;
    })
    .toBe(true);
  if (!target) throw new Error(`${file} not found`);
  return target;
}

async function evaluate<T>(target: Target, expression: string): Promise<T> {
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener('open', done, { once: true }));
  const reply = new Promise<string>((done) =>
    socket.addEventListener('message', ({ data }) => done(String(data)), { once: true }),
  );
  socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
  const { error, result } = JSON.parse(await reply) as {
    error?: { message: string };
    result?: { result: { value: T }; exceptionDetails?: { text: string } };
  };
  socket.close();
  if (!result || result.exceptionDetails) {
    throw new Error(error?.message ?? result?.exceptionDetails?.text ?? 'evaluation failed');
  }
  return result.result.value;
}

/** Opens a new tab in front, which sends ours to the background. */
const leaveTab = (): Promise<unknown> => fetch(`${debugUrl}/json/new?about:blank`, { method: 'PUT' });

const comeBack = (target: Target): Promise<unknown> => fetch(`${debugUrl}/json/activate/${target.id}`);

const STATE = `(() => {
  const pip = window.documentPictureInPicture?.window ?? null;
  const video = (pip?.document ?? document).querySelector('video');
  return { hidden: document.hidden, open: pip !== null, time: video?.currentTime ?? 0, paused: video?.paused, draws: window.canvasDraws ?? 0 };
})()`;

interface State {
  hidden: boolean;
  open: boolean;
  time: number;
  paused: boolean;
  draws: number;
}

const stateOf = (target: Target): Promise<State> => evaluate<State>(target, STATE);

async function startWatching(): Promise<Target> {
  const target = await findTarget('watch.html?captions=canvas');
  // The settings page opens on install and covers our tab. Chrome does not start videos back there.
  await expect
    .poll(async () => {
      await comeBack(target);
      const { hidden, time } = await stateOf(target);
      return !hidden && time > 0.5;
    })
    .toBe(true);
  return target;
}

test('canvas captions keep moving while the tab is in the background', async () => {
  const target = await startWatching();
  pressShortcut();
  await expect.poll(async () => (await stateOf(target)).open).toBe(true);

  await leaveTab();
  await expect.poll(async () => (await stateOf(target)).hidden).toBe(true);
  const before = await stateOf(target);
  await new Promise((done) => setTimeout(done, 2000));
  const after = await stateOf(target);
  expect(after.hidden).toBe(true);
  expect(after.time).toBeGreaterThan(before.time + 1);
  expect(after.draws).toBeGreaterThan(before.draws + 40);

  // Closing the window from another tab means "stop watching".
  await evaluate(target, 'documentPictureInPicture.window.close()');
  await expect.poll(async () => (await stateOf(target)).paused).toBe(true);
});
