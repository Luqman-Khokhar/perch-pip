interface Line {
  start: number;
  text: string;
}

/** Lines rarely stay longer than this, so the same text within it is the same line. */
const SAME_LINE_SECONDS = 8;
/** Players show a line a moment late, and a short lead-in is easier to follow. */
const LEAD_IN_SECONDS = 0.4;
/** A line this new is not the one that was missed. Also lets a second press go one line further. */
const JUST_STARTED_SECONDS = 1;
/** After a longer silence, the last line is not what the person just missed. */
const MAX_BACK_SECONDS = 30;

/** Automatic captions grow word by word, so a longer version is still the same line. */
const isSameLine = (a: string, b: string): boolean => a.startsWith(b) || b.startsWith(a);

/** Remembers when each caption line started, so the last one can be played again. */
export class LineLog {
  #lines: Line[] = [];

  add(start: number, text: string): void {
    const following = this.#lines.findIndex((line) => line.start > start);
    const index = following === -1 ? this.#lines.length : following;
    // Seeking shows known lines again, often from the middle. Keep the earliest start.
    const known = [this.#lines[index - 1], this.#lines[index]].find(
      (line) =>
        line && isSameLine(line.text, text) && Math.abs(line.start - start) < SAME_LINE_SECONDS,
    );
    if (!known) {
      this.#lines.splice(index, 0, { start, text });
      return;
    }
    known.start = Math.min(known.start, start);
    if (text.length > known.text.length) known.text = text;
  }

  /** Where to go to hear the last line again. Null when no line is recent enough. */
  replayFrom(now: number): number | null {
    const line = this.#lines.findLast(({ start }) => start <= now - JUST_STARTED_SECONDS);
    if (!line || now - line.start > MAX_BACK_SECONDS) return null;
    return Math.max(0, line.start - LEAD_IN_SECONDS);
  }

  clear(): void {
    this.#lines = [];
  }
}
