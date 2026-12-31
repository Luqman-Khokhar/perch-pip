import { adoptStyles, h } from '../shared/dom.ts';
import css from './placeholder.css';

const FILLS_PARENT_TOLERANCE = 2;

/** Takes a video out of the page, leaves a stand-in, and can put it back exactly where it was. */
export class VideoMount {
  readonly video: HTMLVideoElement;
  readonly placeholder: HTMLElement;

  constructor(video: HTMLVideoElement, onReturn: () => void) {
    this.video = video;
    this.placeholder = createPlaceholder(video, onReturn);
    video.before(this.placeholder);
  }

  /** False once the site has thrown away the part of the page the video came from. */
  get attached(): boolean {
    return this.placeholder.isConnected;
  }

  restore(): void {
    if (this.attached) {
      this.placeholder.replaceWith(this.video);
    } else {
      // Nowhere to return to. Without this, sound would go on with no way to stop it.
      this.video.pause();
      this.video.remove();
    }
  }
}

function createPlaceholder(video: HTMLVideoElement, onReturn: () => void): HTMLElement {
  const host = h(document, 'div', { 'data-perch': 'placeholder' });
  copyLayout(video, host);

  const shadow = host.attachShadow({ mode: 'closed' });
  adoptStyles(shadow, globalThis, css);
  const button = h(document, 'button', { type: 'button' }, 'Bring it back');
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onReturn();
  });
  shadow.append(h(document, 'p', {}, 'Playing in picture-in-picture'), button);
  return host;
}

/** Holds the video's place so the page around it does not jump. */
function copyLayout(video: HTMLVideoElement, host: HTMLElement): void {
  const style = getComputedStyle(video);
  const parent = video.offsetParent ?? video.parentElement;
  const outOfFlow = style.position === 'absolute' || style.position === 'fixed';
  const fills =
    parent !== null &&
    Math.abs(parent.clientWidth - video.offsetWidth) <= FILLS_PARENT_TOLERANCE &&
    Math.abs(parent.clientHeight - video.offsetHeight) <= FILLS_PARENT_TOLERANCE;

  Object.assign(host.style, {
    display: 'grid',
    boxSizing: 'border-box',
    position: style.position === 'static' ? 'relative' : style.position,
    margin: outOfFlow ? '0' : style.margin,
    // Percentages keep following the player when it resizes. In normal flow the parent may take its
    // height from the video, so a percentage there would collapse to nothing.
    width: fills ? '100%' : `${video.offsetWidth}px`,
    height: fills && outOfFlow ? '100%' : `${video.offsetHeight}px`,
    ...(outOfFlow && {
      left: fills ? '0' : `${video.offsetLeft}px`,
      top: fills ? '0' : `${video.offsetTop}px`,
    }),
  });
}
