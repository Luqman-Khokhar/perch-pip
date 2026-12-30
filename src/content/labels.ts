const SKIP = /^skip\s+(the\s+)?(intro|opening|recap|credits|ending|outro|preview)\b/i;
const SKIP_WITHIN_EPISODE = /\b(intro|opening|recap)\b/i;

export function isSkipLabel(label: string): boolean {
  return SKIP.test(label);
}

/** Safe to press without asking: it only jumps ahead within this episode. */
export function isAutomaticSkip(label: string): boolean {
  return isSkipLabel(label) && SKIP_WITHIN_EPISODE.test(label);
}

/** "  SKIP   INTRO " -> "Skip intro" */
export function tidyLabel(raw: string): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

/** "Watch Frieren - Episode 3 | Crunchyroll" -> "Frieren - Episode 3" */
export function cleanTitle(title: string): string {
  return title
    .replace(/^\(\d+\+?\)\s*/, '')
    .replace(
      /\s*[|–—-]\s*(watch on\s+)?(crunchyroll|youtube|netflix|prime video|vimeo|twitch|disney\+|hulu|max)\s*$/i,
      '',
    )
    .replace(/^watch\s+(?=\S)/i, '')
    .trim();
}
