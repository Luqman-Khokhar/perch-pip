import type { FrameProbe } from './shared/frames.ts';
import { pickFrame } from './shared/frames.ts';
import type { Message } from './shared/messages.ts';
import { ALL_SITES, STREAMING_MATCHES } from './shared/sites.ts';

const ALL_SITES_SCRIPT = 'all-sites';
const BADGE_MS = 2500;

/**
 * Two steps on purpose. The first finds the frame with the best video, and also carries the click's
 * user activation into every frame. The second opens the window in the winning frame only.
 */
async function toggle(tabId: number): Promise<void> {
  let results: chrome.scripting.InjectionResult[];
  try {
    results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ['content.js', 'probe.js'],
      injectImmediately: true,
    });
  } catch {
    // chrome:// pages, the Web Store and PDF viewers do not accept scripts.
    await flashBadge(tabId, 'Perch cannot run on this page');
    return;
  }

  const frame = pickFrame(
    results.map(({ frameId, result }) => ({ frameId, probe: (result ?? null) as FrameProbe | null })),
  );
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frame?.frameId ?? 0] },
    files: ['toggle.js'],
    injectImmediately: true,
  });
}

async function flashBadge(tabId: number, title: string): Promise<void> {
  await Promise.all([
    chrome.action.setBadgeText({ tabId, text: '!' }),
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#b3261e' }),
    chrome.action.setTitle({ tabId, title }),
  ]);
  setTimeout(() => {
    // The tab may be closed by now.
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => undefined);
  }, BADGE_MS);
}

/** Keeps the all-sites content script in step with the optional permission. */
async function syncAllSites(): Promise<void> {
  const [granted, registered] = await Promise.all([
    chrome.permissions.contains({ origins: ALL_SITES }),
    chrome.scripting.getRegisteredContentScripts({ ids: [ALL_SITES_SCRIPT] }),
  ]);
  if (granted && registered.length === 0) {
    await chrome.scripting.registerContentScripts([
      {
        id: ALL_SITES_SCRIPT,
        matches: ALL_SITES,
        excludeMatches: STREAMING_MATCHES,
        js: ['content.js'],
        allFrames: true,
        runAt: 'document_idle',
      },
    ]);
  } else if (!granted && registered.length > 0) {
    await chrome.scripting.unregisterContentScripts({ ids: [ALL_SITES_SCRIPT] });
  }
}

async function focusTab(tab: chrome.tabs.Tab): Promise<void> {
  if (tab.id === undefined) return;
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

chrome.action.onClicked.addListener((tab) => {
  if (tab.id !== undefined) void toggle(tab.id);
});

chrome.runtime.onMessage.addListener((message: Message, sender) => {
  const { tab, frameId } = sender;
  if (tab?.id === undefined) return;
  switch (message.type) {
    case 'focus-tab':
      void focusTab(tab);
      break;
    case 'open-options':
      void chrome.runtime.openOptionsPage();
      break;
    case 'install-bridge':
      void chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [frameId ?? 0] },
        files: ['bridge.js'],
        world: 'MAIN',
        injectImmediately: true,
      });
      break;
  }
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  void syncAllSites();
  if ((reason as string) === 'install') void chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(() => void syncAllSites());
chrome.permissions.onAdded.addListener(() => void syncAllSites());
chrome.permissions.onRemoved.addListener(() => void syncAllSites());
