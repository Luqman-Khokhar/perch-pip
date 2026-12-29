import type { SiteAdapter } from './adapters.ts';
import { isPlayerBox } from './geometry.ts';

const MAX_DEPTH = 12;

/** The closest thing to "the player": the outermost ancestor that still hugs the video. */
export function findPlayerRoot(video: Element, adapter: SiteAdapter): Element {
  const known = adapter.root ? video.closest(adapter.root) : null;
  if (known) return known;

  const videoBox = video.getBoundingClientRect();
  let root = video.parentElement ?? video;
  let current: Element | null = root;
  for (let depth = 0; current && depth < MAX_DEPTH; depth++) {
    if (current === document.body || current === document.documentElement) break;
    const box = current.getBoundingClientRect();
    if (isPlayerBox(box, videoBox)) root = current;
    // Zero-size wrappers are common around absolutely placed videos. Look past them.
    else if (box.width * box.height > 0 && box.width >= videoBox.width) break;
    current = current.parentElement;
  }
  return root;
}
