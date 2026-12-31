import type { PipWindow } from '../shared/document-pip.ts';
import type { SiteAdapter } from './adapters.ts';
import { LIBRARY_CAPTION_LINES, LIKELY_CAPTION_LINES } from './adapters.ts';
import { captionLines } from './caption-text.ts';
import type { Box } from './geometry.ts';
import { coverage, mapBox, pictureBox } from './geometry.ts';

const MAX_CAPTION_CHARS = 300;
const MIN_CANVAS_COVERAGE = 0.7;
const SAME_ASPECT = 0.02;
const CONTROLS = 'button, a, input, select, ul, [role="button"], [role^="menu"], [role="slider"]';

export interface CaptionTarget {
  readonly canvas: HTMLCanvasElement;
  showLines(lines: readonly string[]): void;
  setCaptionsAvailable(available: boolean): void;
}

export interface CaptionSource {
  video: HTMLVideoElement;
  root: Element;
  /** Stands where the video was, so page geometry can still be measured. */
  anchor: Element;
  adapter: SiteAdapter;
}

const boxOf = (element: Element): Box => element.getBoundingClientRect();

const sameAspect = (a: number, b: number): boolean => Math.abs(a / b - 1) < SAME_ASPECT;

/** Menus and buttons can match the broad selectors. A site's own selector does not need this. */
const isOutsideControls = (element: Element): boolean =>
  !element.closest(CONTROLS) && !element.querySelector(CONTROLS);

/**
 * Repeats the page's captions inside the floating window. Players draw them in three ways, and all
 * three are covered: elements over the video, native text tracks, and a canvas.
 */
export class CaptionMirror {
  readonly #source: CaptionSource;
  readonly #target: CaptionTarget;
  readonly #pip: PipWindow;
  readonly #abort = new AbortController();
  readonly #observer: MutationObserver;
  #textFrame = 0;
  #videoFrame = 0;
  #canvas: HTMLCanvasElement | null = null;
  #painted = false;
  #lastText = '';
  #available = false;

  constructor(source: CaptionSource, target: CaptionTarget, pip: PipWindow) {
    this.#source = source;
    this.#target = target;
    this.#pip = pip;

    this.#observer = new MutationObserver(() => this.#scheduleText());
    this.#observer.observe(source.root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden'],
    });

    const { signal } = this.#abort;
    const { textTracks } = source.video;
    const watchTrack = (track: TextTrack | null): void =>
      track?.addEventListener('cuechange', () => this.#scheduleText(), { signal });
    for (const track of textTracks) watchTrack(track);
    textTracks.addEventListener('addtrack', (event) => watchTrack(event.track), { signal });
    textTracks.addEventListener('change', () => this.#scheduleText(), { signal });
    source.video.addEventListener('seeked', () => this.#paint(), { signal });

    this.refresh();
    this.#onVideoFrame();
  }

  /** Called on a slow timer. Catches canvases that appear late and changes while paused. */
  refresh(): void {
    // Players remove or hide the canvas when captions are turned off.
    if (!this.#canvas?.checkVisibility()) this.#canvas = this.#findCanvas();
    this.#scheduleText();
    this.#paint();
    this.#updateAvailability();
  }

  dispose(): void {
    this.#abort.abort();
    this.#observer.disconnect();
    this.#pip.cancelAnimationFrame(this.#textFrame);
    this.#source.video.cancelVideoFrameCallback(this.#videoFrame);
    this.#target.showLines([]);
    this.#clearCanvas();
  }

  /** At most one read per frame, however often the page changes. */
  #scheduleText(): void {
    if (this.#textFrame) return;
    this.#textFrame = this.#pip.requestAnimationFrame(() => {
      this.#textFrame = 0;
      const lines = this.#readLines();
      const text = lines.join('\n');
      if (text === this.#lastText) return;
      this.#lastText = text;
      this.#target.showLines(lines);
      this.#updateAvailability();
    });
  }

  /** Once captions have been seen they stay available: gaps between lines are normal. */
  #updateAvailability(): void {
    if (this.#available) return;
    this.#available =
      this.#lastText !== '' || this.#canvas !== null || this.#showingTracks().length > 0;
    if (this.#available) this.#target.setCaptionsAvailable(true);
  }

  /** Most certain source first, a guess by class name only when there is nothing better. */
  #readLines(): string[] {
    const { captionLines: known } = this.#source.adapter;
    const elements =
      known === undefined
        ? this.#readElements(LIBRARY_CAPTION_LINES, isOutsideControls)
        : this.#readElements(known);
    if (elements.length > 0) return elements;
    const cues = this.#readTracks();
    if (cues.length > 0 || known !== undefined || this.#canvas) return cues;
    return this.#readElements(
      LIKELY_CAPTION_LINES,
      (element) => isOutsideControls(element) && this.#isWhereCaptionsAre(element),
    );
  }

  #readElements(selector: string, accepts: (element: Element) => boolean = () => true): string[] {
    const matches = [...this.#source.root.querySelectorAll(selector)].filter((element) => {
      const length = element.textContent.trim().length;
      if (length === 0 || length > MAX_CAPTION_CHARS) return false;
      return element.checkVisibility({ visibilityProperty: true }) && accepts(element);
    });
    // Matches can nest. Keep the innermost so no line shows twice.
    return matches
      .filter((element) => !matches.some((other) => other !== element && element.contains(other)))
      .flatMap((element) => captionLines(element));
  }

  /** In the lower half of the picture. Tells captions from titles and text around the player. */
  #isWhereCaptionsAre(element: Element): boolean {
    const box = boxOf(element);
    const video = boxOf(this.#source.anchor);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    return (
      x > video.x &&
      x < video.x + video.width &&
      y > video.y + video.height / 2 &&
      y < video.y + video.height
    );
  }

  #showingTracks(): TextTrack[] {
    return [...this.#source.video.textTracks].filter((track) => track.mode === 'showing');
  }

  #readTracks(): string[] {
    return this.#showingTracks()
      .flatMap((track) => [...(track.activeCues ?? [])])
      .flatMap((cue) => ('getCueAsHTML' in cue ? captionLines((cue as VTTCue).getCueAsHTML()) : []));
  }

  #findCanvas(): HTMLCanvasElement | null {
    const { root, anchor, adapter } = this.#source;
    if (adapter.canvasCaptions === false) return null;
    const video = pictureBox(boxOf(anchor), this.#videoAspect());
    return (
      [...root.querySelectorAll('canvas')].find(
        (canvas) => coverage(boxOf(canvas), video) >= MIN_CANVAS_COVERAGE,
      ) ?? null
    );
  }

  #videoAspect(): number {
    const { videoWidth, videoHeight } = this.#source.video;
    return videoHeight > 0 ? videoWidth / videoHeight : 16 / 9;
  }

  #onVideoFrame(): void {
    this.#paint();
    this.#videoFrame = this.#source.video.requestVideoFrameCallback(() => this.#onVideoFrame());
  }

  #paint(): void {
    const source = this.#canvas;
    if (!source?.width || !source.height) {
      this.#clearCanvas();
      return;
    }
    const { canvas } = this.#target;
    const { innerWidth, innerHeight, devicePixelRatio } = this.#pip;
    const width = Math.round(innerWidth * devicePixelRatio);
    const height = Math.round(innerHeight * devicePixelRatio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return;
    const box = this.#canvasBox(source, { x: 0, y: 0, width, height });
    context.clearRect(0, 0, width, height);
    context.drawImage(source, box.x, box.y, box.width, box.height);
    this.#painted = true;
  }

  #clearCanvas(): void {
    if (!this.#painted) return;
    const { canvas } = this.#target;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    this.#painted = false;
  }

  /** Players size this canvas either to the picture or to the whole player, black bars included. */
  #canvasBox(canvas: HTMLCanvasElement, view: Box): Box {
    const videoAspect = this.#videoAspect();
    const picture = pictureBox(view, videoAspect);
    const canvasAspect = canvas.width / canvas.height;
    if (sameAspect(canvasAspect, videoAspect)) return picture;
    // The player saw the video change size and resized its canvas to match our window.
    if (sameAspect(canvasAspect, view.width / view.height)) return view;
    return mapBox(boxOf(canvas), pictureBox(boxOf(this.#source.anchor), videoAspect), picture);
  }
}
