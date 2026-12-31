export interface VideoTraits {
  area: number;
  ready: boolean;
  playing: boolean;
  muted: boolean;
  duration: number;
}

const MIN_AREA = 160 * 90;
const LONG_ENOUGH_SECONDS = 60;

/** Higher is better, 0 means never. Tells the main video from previews, ads and backgrounds. */
export function scoreVideo({ area, ready, playing, muted, duration }: VideoTraits): number {
  if (!ready || area < MIN_AREA) return 0;
  return area * (playing ? 4 : 1) * (muted ? 0.5 : 1) * (duration >= LONG_ENOUGH_SECONDS ? 1.5 : 1);
}

export function isReady(video: HTMLVideoElement): boolean {
  return video.readyState >= HTMLMediaElement.HAVE_METADATA && video.videoWidth > 0;
}

function scoreElement(video: HTMLVideoElement): number {
  const { width, height } = video.getBoundingClientRect();
  return scoreVideo({
    area: width * height,
    ready: isReady(video),
    playing: !video.paused && !video.ended,
    muted: video.muted || video.volume === 0,
    duration: video.duration,
  });
}

function* walkShadowRoots(root: Document | ShadowRoot): Generator<HTMLVideoElement> {
  yield* root.querySelectorAll('video');
  for (const element of root.querySelectorAll('*')) {
    // SVG elements cannot have a shadow root, and Chrome throws when asked about one.
    if (!(element instanceof HTMLElement)) continue;
    // Reaches closed roots too, which some streaming players use.
    const shadow = chrome.dom.openOrClosedShadowRoot(element);
    if (shadow) yield* walkShadowRoots(shadow);
  }
}

export interface FoundVideo {
  video: HTMLVideoElement;
  score: number;
}

export interface VideoSearch {
  exclude?: HTMLVideoElement;
  /** Also look inside shadow roots. Visits every element, so not for use on a timer. */
  deep: boolean;
}

export function findBestVideo({ exclude, deep }: VideoSearch): FoundVideo | null {
  const pickBest = (videos: Iterable<HTMLVideoElement>): FoundVideo | null => {
    let best: FoundVideo | null = null;
    for (const video of videos) {
      if (video === exclude) continue;
      const score = scoreElement(video);
      if (score > (best?.score ?? 0)) best = { video, score };
    }
    return best;
  };
  const found = pickBest(document.querySelectorAll('video'));
  return found ?? (deep ? pickBest(walkShadowRoots(document)) : null);
}
