/**
 * Chrome opens picture-in-picture on tab switch for pages that ask for it through this handler.
 * It asks the person for permission the first time, and only considers videos in the top frame.
 */
const ACTION = 'enterpictureinpicture' as MediaSessionAction;

export class AutoOpen {
  readonly #open: () => void;
  #listening: AbortController | null = null;

  constructor(open: () => void) {
    this.#open = open;
  }

  setEnabled(enabled: boolean): void {
    if (window.top !== window || enabled === (this.#listening !== null)) return;
    if (!enabled) {
      this.#listening?.abort();
      this.#listening = null;
      setHandler(null);
      return;
    }
    this.#listening = new AbortController();
    // Players replace media session handlers when they load a video, so register again on play.
    document.addEventListener('playing', () => setHandler(this.#open), {
      capture: true,
      signal: this.#listening.signal,
    });
    setHandler(this.#open);
  }
}

function setHandler(handler: (() => void) | null): void {
  try {
    navigator.mediaSession.setActionHandler(ACTION, handler);
  } catch {
    // An unsupported action throws. Everything else must keep working without it.
  }
}
