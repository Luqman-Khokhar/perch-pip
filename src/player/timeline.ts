export interface Timeline {
  start: number;
  end: number;
  live: boolean;
}

type Media = Pick<HTMLMediaElement, 'duration' | 'seekable' | 'buffered' | 'currentTime'>;

/** The part of the video that can be seeked. Live streams have no duration, only a moving window. */
export function timelineOf({ duration, seekable }: Media): Timeline {
  if (Number.isFinite(duration)) return { start: 0, end: duration, live: false };
  const live = duration === Infinity;
  return seekable.length > 0
    ? { start: seekable.start(0), end: seekable.end(seekable.length - 1), live }
    : { start: 0, end: 0, live };
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/** Position on the timeline, 0 to 1. */
export function fractionAt(time: number, { start, end }: Timeline): number {
  return end > start ? clamp((time - start) / (end - start), 0, 1) : 0;
}

/** End of the loaded stretch that playback is in right now. */
export function bufferedEnd({ buffered, currentTime }: Media): number {
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime + 0.1 && currentTime <= buffered.end(i)) return buffered.end(i);
  }
  return currentTime;
}

export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

/** Next preset up or down, also from a speed the site chose that is not a preset. */
export function stepRate(current: number, direction: 1 | -1): number {
  return direction > 0
    ? (PLAYBACK_RATES.find((rate) => rate > current + 0.001) ?? PLAYBACK_RATES[PLAYBACK_RATES.length - 1] ?? 2)
    : (PLAYBACK_RATES.findLast((rate) => rate < current - 0.001) ?? PLAYBACK_RATES[0]);
}
