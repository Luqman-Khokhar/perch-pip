import { h } from '../shared/dom.ts';
import { formatTime } from '../shared/time.ts';
import type { Timeline } from './timeline.ts';
import { clamp, fractionAt } from './timeline.ts';

const EMPTY: Timeline = { start: 0, end: 0, live: false };

/** Seek bar. Follows the pointer at once and seeks on release, so slow streams never stutter. */
export class Scrubber {
  readonly element: HTMLElement;
  readonly #fill: HTMLElement;
  readonly #buffer: HTMLElement;
  readonly #thumb: HTMLElement;
  readonly #tip: HTMLElement;
  readonly #onSeek: (seconds: number) => void;
  #timeline = EMPTY;
  #dragging = false;
  #spokenSecond = -1;

  constructor(doc: Document, onSeek: (seconds: number) => void) {
    this.#onSeek = onSeek;
    this.#buffer = h(doc, 'div', { class: 'scrub-buffer' });
    this.#fill = h(doc, 'div', { class: 'scrub-fill' });
    this.#thumb = h(doc, 'div', { class: 'scrub-thumb' });
    this.#tip = h(doc, 'div', { class: 'scrub-tip', 'aria-hidden': 'true' });
    this.element = h(
      doc,
      'div',
      { class: 'scrub', role: 'slider', tabindex: '0', 'aria-label': 'Seek', 'aria-valuemin': '0' },
      h(doc, 'div', { class: 'scrub-track' }, this.#buffer, this.#fill),
      this.#thumb,
      this.#tip,
    );

    this.element.addEventListener('pointerdown', (event) => this.#onDown(event));
    this.element.addEventListener('pointermove', (event) => this.#onMove(event));
    this.element.addEventListener('pointerup', (event) => this.#onUp(event));
    this.element.addEventListener('pointercancel', () => this.#endDrag());
  }

  get dragging(): boolean {
    return this.#dragging;
  }

  update(timeline: Timeline, currentTime: number, bufferedTo: number): void {
    this.#timeline = timeline;
    this.element.hidden = timeline.end <= timeline.start;
    this.#buffer.style.transform = `scaleX(${fractionAt(bufferedTo, timeline)})`;
    if (!this.#dragging) this.#moveTo(fractionAt(currentTime, timeline));

    const second = Math.floor(currentTime);
    if (second === this.#spokenSecond) return;
    this.#spokenSecond = second;
    this.element.setAttribute('aria-valuemax', String(Math.floor(timeline.end - timeline.start)));
    this.element.setAttribute('aria-valuenow', String(Math.floor(currentTime - timeline.start)));
    this.element.setAttribute(
      'aria-valuetext',
      `${formatTime(currentTime)} of ${formatTime(timeline.end)}`,
    );
  }

  #moveTo(fraction: number): void {
    this.#fill.style.transform = `scaleX(${fraction})`;
    this.#thumb.style.transform = `translateX(${fraction * 100}cqw)`;
  }

  #fractionFrom(event: PointerEvent): number {
    const { left, width } = this.element.getBoundingClientRect();
    return width > 0 ? clamp((event.clientX - left) / width, 0, 1) : 0;
  }

  #timeFrom(event: PointerEvent): number {
    const { start, end } = this.#timeline;
    return start + this.#fractionFrom(event) * (end - start);
  }

  #onDown(event: PointerEvent): void {
    if (event.button !== 0 || this.#dragging) return;
    this.#dragging = true;
    this.element.dataset.dragging = '';
    this.element.setPointerCapture(event.pointerId);
    this.#onMove(event);
  }

  #onMove(event: PointerEvent): void {
    const { start, end, live } = this.#timeline;
    const time = this.#timeFrom(event);
    this.#tip.textContent = live ? `-${formatTime(end - time)}` : formatTime(time - start);
    // Keep the bubble inside the window at both ends.
    this.#tip.style.transform = `translateX(clamp(0px, ${this.#fractionFrom(event) * 100}cqw - 50%, 100cqw - 100%))`;
    if (this.#dragging) this.#moveTo(this.#fractionFrom(event));
  }

  #onUp(event: PointerEvent): void {
    if (!this.#dragging) return;
    this.#endDrag();
    this.#onSeek(this.#timeFrom(event));
  }

  #endDrag(): void {
    this.#dragging = false;
    delete this.element.dataset.dragging;
  }
}
