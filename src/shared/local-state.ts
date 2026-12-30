/** Per-device state. Unlike settings, this never syncs. */
const DEFAULT_WIDTH = 480;
const MIN_WIDTH = 240;
const MAX_WIDTH = 1600;

export async function loadWindowWidth(): Promise<number> {
  const { windowWidth } = await chrome.storage.local.get('windowWidth');
  return typeof windowWidth === 'number' && Number.isFinite(windowWidth)
    ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(windowWidth)))
    : DEFAULT_WIDTH;
}

export function saveWindowWidth(windowWidth: number): Promise<void> {
  return chrome.storage.local.set({ windowWidth });
}

/** Hosts whose player broke inside the enhanced window. They get the classic one instead. */
export async function loadClassicSites(): Promise<string[]> {
  const { classicSites } = await chrome.storage.local.get('classicSites');
  return Array.isArray(classicSites)
    ? classicSites.filter((site): site is string => typeof site === 'string')
    : [];
}

export async function addClassicSite(host: string): Promise<void> {
  const sites = await loadClassicSites();
  if (!sites.includes(host)) await chrome.storage.local.set({ classicSites: [...sites, host] });
}

export function clearClassicSites(): Promise<void> {
  return chrome.storage.local.remove('classicSites');
}
