import { createIcon, setIcon } from '../player/icons.ts';
import { h } from '../shared/dom.ts';
import { isExtensionAlive } from '../shared/messages.ts';
import { isReady } from './finder.ts';
import type { Overlay } from './overlay.ts';
import { createOverlay } from './overlay.ts';

const HIDE_MS = 2200;
const MIN_WIDTH = 240;
const MIN_HEIGHT = 135;
const SIZE = 40;
const EDGE_GAP = 14;

export interface LauncherHost {
  /** The stand-in in the page while a window is open. */
  placeholder(): HTMLElement | null;
  toggle(video?: HTMLVideoElement): void;
}

/** The button on the right edge of a video. Shows while the pointer moves over the video. */
export class Launcher {
  readonly #host: LauncherHost;
  readonly #videos = document.getElementsByTagName('video');
  #listening: AbortController | null = null;
  #overlay: Overlay | null = null;
  #button: HTMLButtonElement | null = null;
  #icon: SVGSVGElement | null = null;
  #video: HTMLVideoElement | undefined;
  #hideTimer: ReturnType<typeof setTimeout> | undefined;
  #frame = 0;

  constructor(host: LauncherHost) {
    this.#host = host;
  }

  setEnabled(enabled: boolean): void {
    if (enabled === (this.#listening !== null)) return;
    if (!enabled) {
      this.#listening?.abort();
      this.#listening = null;
      this.#hide();
      return;
    }
    this.#listening = new AbortController();
    const options = { capture: true, passive: true, signal: this.#listening.signal };
    document.addEventListener('pointermove', (event) => this.#onMove(event), options);
    document.addEventListener('scroll', () => this.#hide(), options);
    document.addEventListener('fullscreenchange', () => this.#hide(), options);
  }

  #onMove({ clientX, clientY, target }: PointerEvent): void {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      if (!isExtensionAlive()) {
        this.setEnabled(false);
        return;
      }
      if (target === this.#overlay?.host) {
        // Stay put while the pointer rests on the button itself.
        clearTimeout(this.#hideTimer);
        return;
      }
      this.#update(clientX, clientY);
    });
  }

  #update(x: number, y: number): void {
    if (document.fullscreenElement) return;
    const isUnder = (element: Element): DOMRect | null => {
      const box = element.getBoundingClientRect();
      const inside = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      return inside && box.width >= MIN_WIDTH && box.height >= MIN_HEIGHT ? box : null;
    };

    const placeholder = this.#host.placeholder();
    const placeholderBox = placeholder && isUnder(placeholder);
    if (placeholderBox) {
      this.#show(placeholderBox, undefined);
      return;
    }
    for (const video of this.#videos) {
      const box = isReady(video) ? isUnder(video) : null;
      if (box) {
        this.#show(box, video);
        return;
      }
    }
    this.#hide();
  }

  #show(box: DOMRect, video: HTMLVideoElement | undefined): void {
    this.#video = video;
    const { host } = (this.#overlay ??= this.#create());
    if (this.#button && this.#icon) {
      const text = video ? 'Open picture-in-picture' : 'Bring the video back';
      this.#button.title = text;
      this.#button.setAttribute('aria-label', text);
      setIcon(this.#icon, video ? 'pip' : 'restore');
    }
    // Tall players can run past the screen. Stay on the part that shows.
    const top = Math.max(box.top, 0);
    const bottom = Math.min(box.bottom, innerHeight);
    const right = Math.min(box.right, document.documentElement.clientWidth);
    host.style.left = `${right - SIZE - EDGE_GAP}px`;
    host.style.top = `${(top + bottom - SIZE) / 2}px`;
    if (!host.isConnected) document.documentElement.append(host);
    clearTimeout(this.#hideTimer);
    this.#hideTimer = setTimeout(() => this.#hide(), HIDE_MS);
  }

  #hide(): void {
    clearTimeout(this.#hideTimer);
    this.#overlay?.host.remove();
  }

  #create(): Overlay {
    const overlay = createOverlay('launcher');
    this.#icon = createIcon(document, 'pip');
    this.#button = h(document, 'button', { type: 'button', class: 'launch' }, this.#icon);
    this.#button.addEventListener('click', () => {
      this.#hide();
      this.#host.toggle(this.#video);
    });
    // Players treat clicks and double clicks on them as play and fullscreen.
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick']) {
      overlay.host.addEventListener(type, (event) => event.stopPropagation());
    }
    overlay.shadow.append(this.#button);
    return overlay;
  }
}
