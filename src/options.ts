import { clearClassicSites, loadClassicSites } from './shared/local-state.ts';
import type { Settings } from './shared/settings.ts';
import { loadSettings, onSettingsChange, parseSettings, saveSettings } from './shared/settings.ts';
import { ALL_SITES } from './shared/sites.ts';

function byId(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element;
}

const form = byId('settings') as HTMLFormElement;
const allSites = byId('all-sites') as HTMLInputElement;

function render(settings: Settings): void {
  for (const [name, value] of Object.entries(settings) as [string, string | number | boolean][]) {
    const field = form.elements.namedItem(name);
    if (field instanceof RadioNodeList) field.value = String(value);
    else if (field instanceof HTMLInputElement) field.checked = value === true;
  }
}

function readForm(): Settings {
  const data = new FormData(form);
  return parseSettings({
    windowStyle: data.get('windowStyle'),
    captionSize: data.get('captionSize'),
    seekStep: Number(data.get('seekStep')),
    launcher: data.has('launcher'),
    autoOpen: data.has('autoOpen'),
    autoSkip: data.has('autoSkip'),
  });
}

async function renderAllSites(): Promise<void> {
  allSites.checked = await chrome.permissions.contains({ origins: ALL_SITES });
}

async function renderClassicSites(): Promise<void> {
  const sites = await loadClassicSites();
  byId('classic-sites').hidden = sites.length === 0;
  byId('classic-list').textContent = sites.join(', ');
}

async function renderShortcut(): Promise<void> {
  const commands = await chrome.commands.getAll();
  // Chrome reports a cleared shortcut as an empty string.
  const shortcut = commands.find(({ name }) => name === '_execute_action')?.shortcut ?? '';
  byId('shortcut').textContent = shortcut === '' ? 'your shortcut (none set)' : shortcut;
}

async function renderPinTip(): Promise<void> {
  const { isOnToolbar } = await chrome.action.getUserSettings();
  byId('pin-tip').hidden = isOnToolbar;
}

form.addEventListener('change', (event) => {
  if (event.target === allSites) {
    const change = allSites.checked
      ? chrome.permissions.request({ origins: ALL_SITES })
      : chrome.permissions.remove({ origins: ALL_SITES });
    // Shows the real state again when the person declines Chrome's question.
    void change.finally(() => void renderAllSites());
    return;
  }
  void saveSettings(readForm());
});

byId('change-shortcut').addEventListener('click', (event) => {
  event.preventDefault();
  void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

byId('classic-reset').addEventListener('click', () => {
  void clearClassicSites().then(renderClassicSites);
});

document.addEventListener('visibilitychange', () => {
  // Shortcut and pinning change on Chrome's own pages, so look again on the way back.
  if (!document.hidden) void Promise.all([renderShortcut(), renderPinTip(), renderClassicSites()]);
});

onSettingsChange(render);
render(await loadSettings());
await Promise.all([renderAllSites(), renderClassicSites(), renderShortcut(), renderPinTip()]);
