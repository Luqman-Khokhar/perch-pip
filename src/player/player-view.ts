import type { PageAction } from '../content/page-actions.ts';
import type { PipWindow } from '../shared/document-pip.ts';
import { adoptStyles, h } from '../shared/dom.ts';
import type { Settings } from '../shared/settings.ts';
import { formatTime } from '../shared/time.ts';
import type { IconName } from './icons.ts';
import { createIcon, setIcon } from './icons.ts';
import type { Command } from './keys.ts';
import { commandFor } from './keys.ts';
import { LineLog } from './line-log.ts';
import css from './player.css';
import { Scrubber } from './scrubber.ts';
import { PLAYBACK_RATES, bufferedEnd, clamp, stepRate, timelineOf } from './timeline.ts';

const IDLE_MS = 2200;
const LEAVE_MS = 250;
const SPINNER_DELAY_MS = 300;
const HUD_MS = 900;
const WHEEL_VOLUME = 0.0005;
/** For captions we cannot read, such as those that are part of the picture. */
const REPLAY_WITHOUT_LINES_SECONDS = 5;

export type Notice = 'loading-next' | 'failed' | null;

export interface PlayerHost {
  seek(video: HTMLVideoElement, seconds: number): void;
  goToTab(): void;
}

const percent = (value: number): string => `${Math.round(value * 100)}%`;

/** The floating window's interface. Knows about one video at a time and nothing about the site. */
export class PlayerView {
  readonly canvas: HTMLCanvasElement;
  readonly #pip: PipWindow;
  readonly #host: PlayerHost;
  readonly #root: HTMLElement;
  readonly #stage: HTMLElement;
  readonly #captions: HTMLElement;
  readonly #title: HTMLElement;
  readonly #time: HTMLElement;
  readonly #scrubber: Scrubber;
  readonly #playButton: HTMLButtonElement;
  readonly #backButton: HTMLButtonElement;
  readonly #forwardButton: HTMLButtonElement;
  readonly #nextButton: HTMLButtonElement;
  readonly #replayButton: HTMLButtonElement;
  readonly #captionsButton: HTMLButtonElement;
  readonly #muteButton: HTMLButtonElement;
  readonly #skipButton: HTMLButtonElement;
  readonly #volume: HTMLInputElement;
  readonly #rate: HTMLSelectElement;
  readonly #hud: HTMLElement;
  readonly #notice: HTMLElement;
  readonly #noticeText: HTMLElement;
  readonly #lines = new LineLog();
  #settings: Settings;
  #video: HTMLVideoElement | null = null;
  #videoEvents = new AbortController();
  #skip: PageAction | null = null;
  #next: PageAction | null = null;
  #captionsOn = true;
  #idleTimer = 0;
  #hudTimer = 0;
  #spinnerTimer = 0;
  #progressFrame = 0;

  constructor(pip: PipWindow, settings: Settings, host: PlayerHost) {
    const doc = pip.document;
    this.#pip = pip;
    this.#host = host;
    this.#settings = settings;

    this.#stage = h(doc, 'div', { class: 'stage' });
    this.canvas = h(doc, 'canvas', { class: 'caption-canvas', 'aria-hidden': 'true' });
    const surface = h(doc, 'div', { class: 'surface' });
    this.#captions = h(doc, 'div', { class: 'captions' });
    this.#title = h(doc, 'p', { class: 'title' });
    this.#time = h(doc, 'span', { class: 'time' });
    this.#hud = h(doc, 'div', { class: 'hud', role: 'status' });

    this.#backButton = this.#button('back', 'round', () => this.#run({ do: 'seek', by: -this.#settings.seekStep }));
    this.#playButton = this.#button('play', 'round main', () => this.#run({ do: 'play' }));
    this.#forwardButton = this.#button('forward', 'round', () => this.#run({ do: 'seek', by: this.#settings.seekStep }));
    this.#nextButton = this.#button('next', 'small', () => this.#next?.press());
    this.#replayButton = this.#button('replay', 'small replay', () => this.#run({ do: 'replay' }));
    this.#captionsButton = this.#button('captions', 'small', () => this.#run({ do: 'captions' }));
    this.#muteButton = this.#button('volume', 'small', () => this.#run({ do: 'mute' }));
    this.#nextButton.hidden = true;
    this.#captionsButton.hidden = true;
    label(this.#nextButton, 'Next episode (N)');
    label(this.#replayButton, 'Replay last line (R)');

    this.#skipButton = h(doc, 'button', { type: 'button', class: 'skip' });
    this.#skipButton.hidden = true;
    keepFocus(this.#skipButton);
    this.#skipButton.addEventListener('click', () => this.#skip?.press());

    this.#volume = h(doc, 'input', { type: 'range', class: 'volume', min: '0', max: '1', step: '0.01', 'aria-label': 'Volume' });
    this.#volume.addEventListener('input', () => this.#setVolume(this.#volume.valueAsNumber));
    returnFocus(this.#volume, 'pointerup');

    this.#rate = h(doc, 'select', { class: 'rate', 'aria-label': 'Speed', title: 'Speed (< and >)' });
    for (const rate of PLAYBACK_RATES) this.#rate.append(h(doc, 'option', { value: String(rate) }, `${rate}×`));
    this.#rate.addEventListener('change', () => {
      if (this.#video) this.#video.playbackRate = Number(this.#rate.value);
    });
    returnFocus(this.#rate, 'change');

    this.#scrubber = new Scrubber(doc, (seconds) => this.#seek(seconds));

    this.#noticeText = h(doc, 'p');
    const goToTab = h(doc, 'button', { type: 'button', class: 'text-button' }, 'Go to tab');
    goToTab.addEventListener('click', () => host.goToTab());
    this.#notice = h(doc, 'div', { class: 'notice', role: 'alert' }, this.#noticeText, goToTab);
    this.#notice.hidden = true;

    this.#root = h(
      doc,
      'main',
      { class: 'player', 'data-idle': '' },
      this.#stage,
      this.canvas,
      surface,
      h(doc, 'div', { class: 'shade' }),
      h(doc, 'div', { class: 'spinner' }),
      this.#captions,
      h(doc, 'div', { class: 'center' }, this.#backButton, this.#playButton, this.#forwardButton),
      h(
        doc,
        'div',
        { class: 'bar' },
        this.#title,
        this.#scrubber.element,
        h(
          doc,
          'div',
          { class: 'row' },
          this.#time,
          h(doc, 'span', { class: 'gap' }),
          this.#nextButton,
          this.#replayButton,
          this.#captionsButton,
          this.#rate,
          this.#muteButton,
          this.#volume,
        ),
      ),
      this.#skipButton,
      this.#hud,
      this.#notice,
    );

    adoptStyles(doc, pip, css);
    doc.documentElement.lang = 'en';
    doc.body.replaceChildren(this.#root);
    this.applySettings(settings);
    this.#listen(surface);
  }

  attachVideo(video: HTMLVideoElement): void {
    this.detachVideo();
    this.#video = video;
    this.#stage.replaceChildren(video);
    this.#videoEvents = new AbortController();
    const { signal } = this.#videoEvents;
    const on = (types: string, listener: () => void): void => {
      for (const type of types.split(' ')) video.addEventListener(type, listener, { signal });
    };
    on('play pause ended', () => this.#renderPlayState());
    on('volumechange', () => this.#renderVolume());
    on('ratechange', () => this.#renderRate());
    on('timeupdate durationchange progress seeked', () => this.#renderProgress());
    on('waiting seeking', () => this.#setBusy(true));
    on('playing canplay seeked pause', () => this.#setBusy(false));
    // Some players load the next episode into the same element.
    on('emptied', () => this.#lines.clear());

    this.#lines.clear();
    this.#setBusy(false);
    this.#renderPlayState();
    this.#renderVolume();
    this.#renderRate();
    this.#renderProgress();
  }

  /** Stops listening. The caller decides where the video goes next. */
  detachVideo(): void {
    this.#videoEvents.abort();
    this.#video = null;
  }

  applySettings(settings: Settings): void {
    this.#settings = settings;
    const { seekStep, captionSize } = settings;
    this.#root.dataset.captionSize = captionSize;
    label(this.#backButton, `Back ${seekStep} seconds (left arrow)`);
    label(this.#forwardButton, `Forward ${seekStep} seconds (right arrow)`);
    for (const button of [this.#backButton, this.#forwardButton]) {
      const text = button.querySelector('text');
      if (text) text.textContent = String(seekStep);
    }
  }

  setTitle(title: string): void {
    if (this.#title.textContent === title) return;
    this.#title.textContent = title;
    this.#pip.document.title = title;
  }

  setSkip(action: PageAction | null): void {
    this.#skip = action;
    this.#skipButton.hidden = action === null;
    if (action && this.#skipButton.textContent !== action.label) this.#skipButton.textContent = action.label;
  }

  setNext(action: PageAction | null): void {
    this.#next = action;
    this.#nextButton.hidden = action === null;
  }

  setNotice(notice: Notice): void {
    this.#notice.hidden = notice === null;
    if (notice === null) return;
    this.#noticeText.textContent =
      notice === 'loading-next'
        ? 'Waiting for the next video…'
        : 'The site stopped this video. Reload it in the tab to keep watching.';
  }

  showLines(lines: readonly string[]): void {
    const doc = this.#pip.document;
    if (this.#video && lines.length > 0) this.#lines.add(this.#video.currentTime, lines.join('\n'));
    this.#captions.replaceChildren(...lines.map((line) => h(doc, 'p', {}, h(doc, 'span', {}, line))));
  }

  setCaptionsAvailable(available: boolean): void {
    this.#captionsButton.hidden = !available;
    this.#renderCaptionsButton();
  }

  /** Resizes the window to the video's shape, which removes black bars. Needs a click or key press. */
  fitToVideo(): void {
    const { videoWidth, videoHeight } = this.#video ?? {};
    if (!videoWidth || !videoHeight) return;
    const { innerWidth, innerHeight, outerWidth, outerHeight } = this.#pip;
    const height = Math.round((innerWidth * videoHeight) / videoWidth);
    try {
      this.#pip.resizeTo(outerWidth, height + outerHeight - innerHeight);
    } catch {
      // Chrome refuses without a recent click. The window simply keeps its shape.
    }
  }

  #button(icon: IconName, className: string, onClick: () => void): HTMLButtonElement {
    const doc = this.#pip.document;
    const hasNumber = icon === 'back' || icon === 'forward';
    const button = h(
      doc,
      'button',
      { type: 'button', class: className },
      createIcon(doc, icon, hasNumber ? String(this.#settings.seekStep) : undefined),
    );
    keepFocus(button);
    button.addEventListener('click', onClick);
    return button;
  }

  #listen(surface: HTMLElement): void {
    const doc = this.#pip.document;
    surface.addEventListener('click', () => this.#run({ do: 'play' }));
    surface.addEventListener('dblclick', () => this.fitToVideo());
    doc.addEventListener('pointermove', () => this.#wake(IDLE_MS));
    doc.documentElement.addEventListener('pointerleave', () => this.#wake(LEAVE_MS));
    doc.addEventListener('focusin', () => this.#wake(IDLE_MS));
    doc.addEventListener('keydown', (event) => this.#onKey(event));
    doc.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        if (!this.#video) return;
        const from = this.#video.muted ? 0 : this.#video.volume;
        this.#setVolume(from - event.deltaY * WHEEL_VOLUME);
        this.#showHud(`Volume ${percent(this.#video.volume)}`);
      },
      { passive: false },
    );
  }

  #onKey(event: KeyboardEvent): void {
    const target = event.target as Element;
    const pressesTarget = target.matches('button, select') && (event.key === ' ' || event.key === 'Enter');
    const movesTarget = target.matches('select, input') && /^(Arrow|Home|End|Page)/.test(event.key);
    if (pressesTarget || movesTarget) return;
    const command = commandFor(event, this.#settings.seekStep);
    if (!command) return;
    event.preventDefault();
    this.#run(command, true);
  }

  #run(command: Command, announce = false): void {
    const video = this.#video;
    if (!video) return;
    const say = (text: string): void => {
      if (announce) this.#showHud(text);
    };
    switch (command.do) {
      case 'play':
        // A refused play() leaves the video paused, and the button already says so.
        if (video.paused) video.play().catch(() => undefined);
        else video.pause();
        break;
      case 'seek':
        this.#seek(video.currentTime + command.by);
        say(`${command.by > 0 ? '+' : '−'}${Math.abs(command.by)} s`);
        break;
      case 'replay': {
        const from = this.#lines.replayFrom(video.currentTime);
        this.#seek(from ?? video.currentTime - REPLAY_WITHOUT_LINES_SECONDS);
        say(from === null ? `−${REPLAY_WITHOUT_LINES_SECONDS} s` : 'Last line');
        break;
      }
      case 'jump': {
        const { start, end } = timelineOf(video);
        this.#seek(start + command.to * (end - start));
        say(percent(command.to));
        break;
      }
      case 'volume':
        this.#setVolume((video.muted ? 0 : video.volume) + command.by);
        say(`Volume ${percent(video.volume)}`);
        break;
      case 'mute':
        video.muted = !video.muted;
        say(video.muted ? 'Muted' : `Volume ${percent(video.volume)}`);
        break;
      case 'rate':
        video.playbackRate = stepRate(video.playbackRate, command.by);
        say(`Speed ${video.playbackRate}×`);
        break;
      case 'captions':
        if (this.#captionsButton.hidden) break;
        this.#captionsOn = !this.#captionsOn;
        this.#renderCaptionsButton();
        say(this.#captionsOn ? 'Captions on' : 'Captions off');
        break;
      case 'skip':
        this.#skip?.press();
        break;
      case 'next':
        this.#next?.press();
        break;
      case 'fit':
        this.fitToVideo();
        break;
    }
  }

  #seek(seconds: number): void {
    if (!this.#video) return;
    const { start, end } = timelineOf(this.#video);
    if (end > start) this.#host.seek(this.#video, clamp(seconds, start, end));
  }

  #setVolume(value: number): void {
    if (!this.#video) return;
    const volume = clamp(value, 0, 1);
    this.#video.volume = volume;
    this.#video.muted = volume === 0;
  }

  #wake(idleAfter: number): void {
    delete this.#root.dataset.idle;
    this.#pip.clearTimeout(this.#idleTimer);
    this.#idleTimer = this.#pip.setTimeout(() => this.#sleep(), idleAfter);
    if (!this.#progressFrame) this.#animateProgress();
  }

  #sleep(): void {
    // Never hide controls from under a drag or a keyboard user.
    if (this.#scrubber.dragging || this.#root.querySelector(':focus-visible')) {
      this.#wake(IDLE_MS);
      return;
    }
    this.#root.dataset.idle = '';
  }

  /** Runs only while the controls show, so an idle window costs nothing. */
  #animateProgress(): void {
    this.#progressFrame = 0;
    if (this.#root.dataset.idle !== undefined) return;
    this.#renderProgress();
    this.#progressFrame = this.#pip.requestAnimationFrame(() => this.#animateProgress());
  }

  #renderProgress(): void {
    const video = this.#video;
    if (!video) return;
    const timeline = timelineOf(video);
    this.#scrubber.update(timeline, video.currentTime, bufferedEnd(video));
    const text = timeline.live
      ? 'Live'
      : `${formatTime(video.currentTime)} / ${formatTime(timeline.end)}`;
    if (this.#time.textContent !== text) this.#time.textContent = text;
  }

  #renderPlayState(): void {
    const paused = this.#video?.paused ?? true;
    this.#setButton(this.#playButton, paused ? 'play' : 'pause', paused ? 'Play (space)' : 'Pause (space)');
  }

  #renderVolume(): void {
    if (!this.#video) return;
    const { muted, volume } = this.#video;
    const level = muted ? 0 : volume;
    this.#volume.valueAsNumber = level;
    this.#volume.style.setProperty('--level', percent(level));
    this.#setButton(this.#muteButton, level === 0 ? 'muted' : 'volume', level === 0 ? 'Unmute (M)' : 'Mute (M)');
  }

  #renderRate(): void {
    if (!this.#video) return;
    const value = String(this.#video.playbackRate);
    if (![...this.#rate.options].some((option) => option.value === value)) {
      this.#rate.append(h(this.#pip.document, 'option', { value }, `${value}×`));
    }
    this.#rate.value = value;
  }

  #renderCaptionsButton(): void {
    this.#root.classList.toggle('captions-off', !this.#captionsOn);
    this.#captionsButton.setAttribute('aria-pressed', String(this.#captionsOn));
    label(this.#captionsButton, 'Captions (C)');
  }

  #setButton(button: HTMLButtonElement, icon: IconName, text: string): void {
    const svg = button.querySelector('svg');
    if (svg) setIcon(svg, icon);
    label(button, text);
  }

  #setBusy(busy: boolean): void {
    this.#pip.clearTimeout(this.#spinnerTimer);
    if (!busy) delete this.#root.dataset.busy;
    // Short waits are normal while seeking. A spinner there would only flicker.
    else this.#spinnerTimer = this.#pip.setTimeout(() => (this.#root.dataset.busy = ''), SPINNER_DELAY_MS);
  }

  #showHud(text: string): void {
    this.#hud.textContent = text;
    this.#hud.dataset.show = '';
    this.#pip.clearTimeout(this.#hudTimer);
    this.#hudTimer = this.#pip.setTimeout(() => delete this.#hud.dataset.show, HUD_MS);
  }
}

function label(button: HTMLButtonElement, text: string): void {
  if (button.title === text) return;
  button.title = text;
  button.setAttribute('aria-label', text);
}

/** Mouse clicks must not move focus, or the next space press would hit this button, not play. */
function keepFocus(button: HTMLButtonElement): void {
  button.addEventListener('mousedown', (event) => event.preventDefault());
}

/** Same for controls that need focus while the mouse uses them. Keyboard users keep theirs. */
function returnFocus(control: HTMLElement, doneEvent: 'pointerup' | 'change'): void {
  let byPointer = false;
  control.addEventListener('pointerdown', () => (byPointer = true));
  control.addEventListener('keydown', () => (byPointer = false));
  control.addEventListener(doneEvent, () => {
    if (byPointer) control.blur();
  });
}
