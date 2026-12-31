import type { Notice } from '../player/player-view.ts';
import { PlayerView } from '../player/player-view.ts';
import type { DocumentPip, PipWindow } from '../shared/document-pip.ts';
import { saveWindowWidth } from '../shared/local-state.ts';
import { send } from '../shared/messages.ts';
import type { Settings } from '../shared/settings.ts';
import type { SiteAdapter } from './adapters.ts';
import { SEEK_EVENT } from './bridge-events.ts';
import { CaptionMirror } from './captions.ts';
import { findBestVideo, isReady } from './finder.ts';
import { VideoMount } from './mount.ts';
import { findNext, findSkip, mediaTitle } from './page-actions.ts';
import { findPlayerRoot } from './player-root.ts';
import type { Session } from './session.ts';

const BEAT_MS = 500;
/** Beats between checks for things that rarely change. */
const SLOW_BEATS = 4;
const NEXT_VIDEO_TIMEOUT_MS = 25_000;
const MIN_NEXT_VIDEO_SHARE = 0.5;
const BROKEN_WITHIN_MS = 5000;
const AUTO_SKIP_COOLDOWN_MS = 6000;
const PAUSE_CHECK_MS = 400;
const SAVE_SIZE_MS = 500;

export interface EnhancedOptions {
  adapter: SiteAdapter;
  settings: Settings;
  width: number;
  onClose: () => void;
  /** The video failed right after the move, so this site needs the classic window. */
  onBroken: () => void;
}

export async function openEnhanced(
  api: DocumentPip,
  video: HTMLVideoElement,
  options: EnhancedOptions,
): Promise<EnhancedSession> {
  const { width } = options;
  const height = Math.round((width * video.videoHeight) / video.videoWidth);
  const pip = await api.requestWindow({ width, height });
  return new EnhancedSession(pip, video, options);
}

/** Owns one floating window from opening to closing, across episode changes. */
export class EnhancedSession implements Session {
  readonly #pip: PipWindow;
  readonly #options: EnhancedOptions;
  readonly #view: PlayerView;
  #settings: Settings;
  #mount!: VideoMount;
  #root!: Element;
  #captions!: CaptionMirror;
  #mountedAt = 0;
  /** Size of the video in the page. Kept because the stand-in measures zero once it is removed. */
  #pageArea = 0;
  #lostAt = 0;
  #inShadowRoot = false;
  #skippedAt = -Infinity;
  #beats = 0;
  #sizeTimer = 0;
  #closed = false;

  constructor(pip: PipWindow, video: HTMLVideoElement, options: EnhancedOptions) {
    this.#pip = pip;
    this.#options = options;
    this.#settings = options.settings;
    this.#view = new PlayerView(pip, options.settings, {
      seek: (target, seconds) => this.#seek(target, seconds),
      goToTab: () => {
        send({ type: 'focus-tab' });
        this.close();
      },
    });
    this.#mountVideo(video);
    if (options.adapter.seekThroughPage) send({ type: 'install-bridge' });

    pip.addEventListener('pagehide', () => this.#finish(true), { once: true });
    pip.addEventListener('resize', () => {
      pip.clearTimeout(this.#sizeTimer);
      this.#sizeTimer = pip.setTimeout(() => void saveWindowWidth(pip.innerWidth), SAVE_SIZE_MS);
    });
    // The floating window's timers keep running at full speed while the tab is in the background.
    pip.setInterval(() => this.#beat(), BEAT_MS);
    this.#beat();
  }

  /** What stands in the page where the video was. */
  get placeholder(): HTMLElement {
    return this.#mount.placeholder;
  }

  applySettings(settings: Settings): void {
    this.#settings = settings;
    this.#view.applySettings(settings);
  }

  close(): void {
    this.#finish(false);
    this.#pip.close();
  }

  #mountVideo(video: HTMLVideoElement): void {
    const { adapter, onBroken } = this.#options;
    const wasPlaying = !video.paused;
    this.#root = findPlayerRoot(video, adapter);
    this.#pageArea = areaOf(video);
    this.#inShadowRoot = video.getRootNode() !== document;
    this.#mount = new VideoMount(video, () => this.close());
    this.#view.attachVideo(video);
    this.#mountedAt = performance.now();
    if (wasPlaying) resume(video);

    this.#captions = new CaptionMirror(
      { video, root: this.#root, anchor: this.#mount.placeholder, adapter },
      this.#view,
      this.#pip,
    );
    video.addEventListener(
      'error',
      () => {
        if (this.#mount.video !== video || this.#closed) return;
        const early = performance.now() - this.#mountedAt < BROKEN_WITHIN_MS;
        // A dropped connection says nothing about whether this site's player can be moved.
        if (early && video.error?.code !== MediaError.MEDIA_ERR_NETWORK) onBroken();
      },
      { once: true },
    );
  }

  #beat(): void {
    this.#followPage();
    this.#captions.refresh();

    const skip = findSkip(this.#root, this.#options.adapter);
    this.#view.setSkip(skip);
    const now = performance.now();
    if (skip?.automatic && this.#settings.autoSkip && now - this.#skippedAt > AUTO_SKIP_COOLDOWN_MS) {
      this.#skippedAt = now;
      skip.press();
    }

    if (this.#beats++ % SLOW_BEATS === 0) {
      this.#view.setNext(findNext(this.#options.adapter));
      this.#view.setTitle(mediaTitle());
    }
  }

  /**
   * Sites often build a new player for the next episode. Spot that and carry on in the same window,
   * which plain picture-in-picture cannot do.
   */
  #followPage(): void {
    const { video, attached } = this.#mount;
    const dead = video.ended || video.error !== null || !isReady(video);
    if (attached && !dead) {
      this.#setLost(false);
      return;
    }

    const next = findBestVideo({ exclude: video, deep: this.#inShadowRoot })?.video;
    if (next && this.#replaces(next, dead)) {
      this.#captions.dispose();
      this.#view.detachVideo();
      this.#mount.restore();
      this.#mountVideo(next);
      this.#setLost(false);
      return;
    }

    if (attached) {
      this.#view.setNotice(video.error ? 'failed' : null);
      return;
    }
    // The page moved on but the video still plays, so let people browse while they watch.
    this.#setLost(dead);
    if (dead && performance.now() - this.#lostAt > NEXT_VIDEO_TIMEOUT_MS) this.close();
  }

  /** Guards against previews and trailers taking over the window. */
  #replaces(next: HTMLVideoElement, dead: boolean): boolean {
    if (areaOf(next) < this.#pageArea * MIN_NEXT_VIDEO_SHARE) return false;
    // Something is still playing here. Only a video the person can hear in the page outranks it.
    if (!dead) return !next.paused && !next.muted;
    // With its player gone, a big video that is ready to play is the next episode, even if paused.
    return !this.#mount.attached || !next.paused;
  }

  #setLost(lost: boolean): void {
    if (lost === this.#lostAt > 0) return;
    this.#lostAt = lost ? performance.now() : 0;
    const notice: Notice = lost ? 'loading-next' : null;
    this.#view.setNotice(notice);
  }

  #seek(video: HTMLVideoElement, seconds: number): void {
    if (this.#options.adapter.seekThroughPage) {
      document.dispatchEvent(new CustomEvent(SEEK_EVENT, { detail: seconds }));
    } else {
      video.currentTime = seconds;
    }
  }

  #finish(closedByUser: boolean): void {
    if (this.#closed) return;
    this.#closed = true;
    const { video } = this.#mount;
    const wasPlaying = !video.paused;
    this.#captions.dispose();
    this.#view.detachVideo();
    this.#mount.restore();
    if (wasPlaying && video.isConnected) {
      resume(video);
      // Closing the window from another tab means "stop". Going back to the tab does not, and the
      // tab needs a moment to become visible before the two can be told apart.
      if (closedByUser) {
        setTimeout(() => {
          if (document.hidden) video.pause();
        }, PAUSE_CHECK_MS);
      }
    }
    this.#options.onClose();
  }
}

function areaOf(element: Element): number {
  const { width, height } = element.getBoundingClientRect();
  return width * height;
}

/** Moving an element between documents can pause it. Does nothing when it kept playing. */
function resume(video: HTMLVideoElement): void {
  // Autoplay rules may refuse. The video then stays paused with a play button showing.
  video.play().catch(() => undefined);
}
