export const SEEK_STEPS = [5, 10, 15, 30] as const;
export const CAPTION_SIZES = ['small', 'medium', 'large'] as const;
export const WINDOW_STYLES = ['enhanced', 'classic'] as const;

export type SeekStep = (typeof SEEK_STEPS)[number];
export type CaptionSize = (typeof CAPTION_SIZES)[number];
export type WindowStyle = (typeof WINDOW_STYLES)[number];

export interface Settings {
  /** "enhanced" draws our own player; "classic" uses the browser's plain window. */
  windowStyle: WindowStyle;
  /** Show the button on top of videos. */
  launcher: boolean;
  /** Open by itself when the user leaves the tab. */
  autoOpen: boolean;
  /** Press the site's own "Skip intro" and "Skip recap" buttons. */
  autoSkip: boolean;
  seekStep: SeekStep;
  captionSize: CaptionSize;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  windowStyle: 'enhanced',
  launcher: true,
  autoOpen: false,
  autoSkip: false,
  seekStep: 10,
  captionSize: 'medium',
};

const oneOf = <T>(options: readonly T[], value: unknown, fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

/** Stored values may come from an older version or another device, so never trust their shape. */
export function parseSettings(raw: Record<string, unknown>): Settings {
  const d = DEFAULT_SETTINGS;
  return {
    windowStyle: oneOf(WINDOW_STYLES, raw.windowStyle, d.windowStyle),
    launcher: bool(raw.launcher, d.launcher),
    autoOpen: bool(raw.autoOpen, d.autoOpen),
    autoSkip: bool(raw.autoSkip, d.autoSkip),
    seekStep: oneOf(SEEK_STEPS, raw.seekStep, d.seekStep),
    captionSize: oneOf(CAPTION_SIZES, raw.captionSize, d.captionSize),
  };
}

export async function loadSettings(): Promise<Settings> {
  return parseSettings(await chrome.storage.sync.get());
}

export function saveSettings(patch: Partial<Settings>): Promise<void> {
  return chrome.storage.sync.set(patch);
}

export function onSettingsChange(listener: (settings: Settings) => void): void {
  chrome.storage.sync.onChanged.addListener(() => {
    void loadSettings().then(listener);
  });
}
