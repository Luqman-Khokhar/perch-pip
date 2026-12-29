import { ALL_SITES, STREAMING_MATCHES } from './shared/sites.ts';

const ICONS = { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' };

export const createManifest = (version: string): chrome.runtime.ManifestV3 => ({
  manifest_version: 3,
  name: 'Perch: Picture-in-Picture',
  short_name: 'Perch',
  version,
  description:
    'Watch any video in a floating window with captions, seeking, speed and skip intro. Built for Crunchyroll, works everywhere.',
  // The oldest version the browser tests ran on. Captions in a background tab depend on it.
  minimum_chrome_version: '147',
  icons: ICONS,
  action: { default_title: 'Open picture-in-picture', default_icon: ICONS },
  background: { service_worker: 'background.js', type: 'module' },
  options_ui: { page: 'options.html', open_in_tab: true },
  permissions: ['activeTab', 'scripting', 'storage'],
  host_permissions: STREAMING_MATCHES,
  optional_host_permissions: ALL_SITES,
  content_scripts: [
    { matches: STREAMING_MATCHES, js: ['content.js'], all_frames: true, run_at: 'document_idle' },
  ],
  commands: {
    _execute_action: { suggested_key: { default: 'Alt+P' }, description: 'Open or close the window' },
  },
});
