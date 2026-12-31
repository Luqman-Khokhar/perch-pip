import { getDocumentPip } from '../shared/document-pip.ts';
import type { FrameProbe } from '../shared/frames.ts';
import { addClassicSite, loadClassicSites, loadWindowWidth } from '../shared/local-state.ts';
import { send } from '../shared/messages.ts';
import type { Settings } from '../shared/settings.ts';
import { DEFAULT_SETTINGS, loadSettings, onSettingsChange } from '../shared/settings.ts';
import { adapterFor } from './adapters.ts';
import { AutoOpen } from './auto-open.ts';
import { openClassic } from './classic-session.ts';
import { EnhancedSession, openEnhanced } from './enhanced-session.ts';
import { findBestVideo } from './finder.ts';
import { Launcher } from './launcher.ts';
import { createSeek } from './seek.ts';
import type { Session } from './session.ts';
import { showToast } from './toast.ts';

const BIG_FRAME_WIDTH = 300;
const BIG_FRAME_HEIGHT = 160;

/** One per frame. Decides which window to open and keeps at most one. */
export class Controller {
  readonly #adapter = adapterFor(location.hostname);
  readonly #ready: Promise<void>;
  readonly #launcher: Launcher;
  readonly #autoOpen: AutoOpen;
  #settings: Settings = { ...DEFAULT_SETTINGS };
  #session: Session | null = null;
  #opening = false;
  #openedByItself = false;

  constructor() {
    this.#launcher = new Launcher({
      placeholder: () =>
        this.#session instanceof EnhancedSession ? this.#session.placeholder : null,
      toggle: (video) => void this.toggle(video),
    });
    this.#autoOpen = new AutoOpen(() => {
      const found = findBestVideo({ deep: true });
      if (!this.#session && found) void this.#open(found.video, true);
    });
    this.#ready = loadSettings().then((settings) => this.#apply(settings));
    onSettingsChange((settings) => this.#apply(settings));

    document.addEventListener('visibilitychange', () => {
      // A window that opened itself has done its job once the person is back.
      if (!document.hidden && this.#openedByItself) this.#session?.close();
    });
  }

  probe(): FrameProbe {
    return {
      score: findBestVideo({ deep: true })?.score ?? 0,
      open: this.#session !== null || document.pictureInPictureElement !== null,
    };
  }

  async toggle(video?: HTMLVideoElement): Promise<void> {
    if (this.#session) {
      this.#session.close();
      return;
    }
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
      return;
    }
    const target = video ?? findBestVideo({ deep: true })?.video;
    if (target) await this.#open(target, false);
    else explainMissingVideo();
  }

  #apply(settings: Settings): void {
    this.#settings = settings;
    this.#launcher.setEnabled(settings.launcher);
    this.#autoOpen.setEnabled(settings.autoOpen);
    if (this.#session instanceof EnhancedSession) this.#session.applySettings(settings);
  }

  async #open(video: HTMLVideoElement, byItself: boolean): Promise<void> {
    if (this.#opening) return;
    this.#opening = true;
    try {
      await this.#ready;
      if (document.fullscreenElement) await document.exitFullscreen();
      this.#session = await this.#openWindow(video);
      this.#openedByItself = byItself;
      // The person may already be back, in which case the check above has come and gone.
      if (byItself && !document.hidden) this.#session.close();
    } catch (error) {
      console.debug('[Perch] could not open the window', error);
      if (!byItself) showToast('Chrome blocked the window. Click anywhere on the page, then try again.');
    } finally {
      this.#opening = false;
    }
  }

  async #openWindow(video: HTMLVideoElement): Promise<Session> {
    const onClose = (): void => {
      this.#session = null;
      this.#openedByItself = false;
    };
    const api = this.#settings.windowStyle === 'enhanced' ? getDocumentPip() : null;
    const [width, classicSites] = await Promise.all([loadWindowWidth(), loadClassicSites()]);
    if (!api || classicSites.includes(location.hostname)) {
      return openClassic(video, this.#settings.seekStep, createSeek(this.#adapter), onClose);
    }
    return openEnhanced(api, video, {
      adapter: this.#adapter,
      settings: this.#settings,
      width,
      onClose,
      onBroken: () => {
        void addClassicSite(location.hostname);
        this.#session?.close();
        showToast('This site needs the classic window. Reload the page and open it again.');
      },
    });
  }
}

function explainMissingVideo(): void {
  const embedded = [...document.querySelectorAll('iframe')].some(
    ({ offsetWidth, offsetHeight }) =>
      offsetWidth >= BIG_FRAME_WIDTH && offsetHeight >= BIG_FRAME_HEIGHT,
  );
  if (embedded) {
    showToast('No video found. If it sits in an embedded player, allow Perch on all sites.', {
      label: 'Settings',
      run: () => send({ type: 'open-options' }),
    });
  } else {
    showToast('No video found here. Start one, then try again.');
  }
}
