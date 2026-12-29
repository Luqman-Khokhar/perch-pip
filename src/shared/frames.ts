/** What one frame reports back when asked for its best video. */
export interface FrameProbe {
  score: number;
  /** A window opened from this frame is showing right now. */
  open: boolean;
}

export interface FrameResult {
  frameId: number;
  probe: FrameProbe | null;
}

/** An open window always wins, so the same click closes it. Otherwise the best video does. */
export function pickFrame(results: readonly FrameResult[]): FrameResult | null {
  let best: FrameResult | null = null;
  for (const result of results) {
    if (!result.probe) continue;
    if (result.probe.open) return result;
    if (result.probe.score > (best?.probe?.score ?? 0)) best = result;
  }
  return best;
}
