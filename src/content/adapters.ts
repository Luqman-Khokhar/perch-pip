/**
 * Everything site specific lives here. An entry only adds hints: a site without one still works
 * through the generic rules.
 */
export interface SiteAdapter {
  /** The element that wraps video, captions and controls. */
  root?: string;
  /** One match per caption line. */
  captionLines?: string;
  /** Captions are painted on a canvas above the video. */
  canvasCaptions?: boolean;
  skip?: string;
  next?: string;
  /** The player breaks when currentTime is set directly, so seek through its own API. */
  seekThroughPage?: boolean;
}

const ADAPTERS: readonly (readonly [host: RegExp, adapter: SiteAdapter])[] = [
  [
    /(^|\.)crunchyroll\.com$/,
    {
      // An unnamed list beside the video. With Japanese audio, subtitles are part of the picture.
      captionLines: '.bitmovinplayer-container ul > li',
      canvasCaptions: true,
      skip: '[data-testid="skipButton"], [data-testid*="skip" i]',
      next: '[data-t="next-episode"] a, a[data-t="next-episode"], [data-testid*="next-episode" i]',
    },
  ],
  [
    /(^|\.)youtube(-nocookie)?\.com$/,
    {
      root: '.html5-video-player',
      captionLines: '.caption-window .caption-visual-line',
      canvasCaptions: false,
      next: '.ytp-next-button',
    },
  ],
  [
    /(^|\.)netflix\.com$/,
    {
      root: '[data-uia="player"], .watch-video',
      captionLines: '.player-timedtext-text-container',
      canvasCaptions: false,
      skip: '[data-uia="player-skip-intro"], [data-uia="player-skip-recap"], [data-uia="player-skip-preplay"]',
      next: '[data-uia="control-next"], [data-uia="next-episode-seamless-button"]',
      seekThroughPage: true,
    },
  ],
  [
    /(^|\.)primevideo\.com$/,
    {
      root: '.webPlayerSDKContainer, .atvwebplayersdk-player-container',
      captionLines: '.atvwebplayersdk-captions-text',
      skip: '.atvwebplayersdk-skipelement-button',
      next: '.atvwebplayersdk-nexttitle-button',
    },
  ],
  [
    /(^|\.)disneyplus\.com$/,
    { captionLines: '.dss-subtitle-renderer-line, .hive-subtitle-renderer-line' },
  ],
  [/(^|\.)(hbo)?max\.com$/, { captionLines: '[data-testid="cueBoxRowTextCue"]' }],
  [/(^|\.)twitch\.tv$/, { captionLines: '.player-captions-container__caption-line' }],
];

export function adapterFor(hostname: string): SiteAdapter {
  return ADAPTERS.find(([host]) => host.test(hostname))?.[1] ?? {};
}

/** Caption lines in the common player libraries. */
export const LIBRARY_CAPTION_LINES = [
  '.bmpui-ui-subtitle-label',
  '.vjs-text-track-cue',
  '.jw-text-track-cue',
  '.shaka-text-container',
  '.plyr__caption',
  '.vds-captions [data-part="cue"]',
].join(',');

/** A guess by class name, for players nobody has described yet. Needs extra checks on position. */
export const LIKELY_CAPTION_LINES =
  '[class*="subtitle" i], [class*="caption" i], [class*="timedtext" i]';
