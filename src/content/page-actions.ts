import type { SiteAdapter } from './adapters.ts';
import { cleanTitle, isAutomaticSkip, isSkipLabel, tidyLabel } from './labels.ts';

export interface PageAction {
  label: string;
  automatic: boolean;
  press(): void;
}

const MAX_LABEL = 40;
const DISABLED = ':disabled, [aria-disabled="true"]';
const GENERIC_SKIP = 'button, [role="button"], [data-testid*="skip" i], [class*="skip" i]';
const GENERIC_NEXT =
  '[aria-label^="next episode" i], [title^="next episode" i], [aria-label^="next video" i], [data-testid*="next-episode" i]';

const labelOf = (element: Element): string =>
  tidyLabel(element.getAttribute('aria-label') ?? element.textContent);

function isUsable(element: Element): boolean {
  if (element.matches(DISABLED)) return false;
  // Fades never progress in a hidden tab, so opacity says nothing there.
  return element.checkVisibility({ visibilityProperty: true, opacityProperty: !document.hidden });
}

/** The site's own "Skip intro" style button, while it is on screen. */
export function findSkip(root: Element, adapter: SiteAdapter): PageAction | null {
  const search = (selector: string, accepts: (label: string) => boolean): PageAction | null => {
    for (const element of root.querySelectorAll<HTMLElement>(selector)) {
      const label = labelOf(element);
      if (!label || label.length > MAX_LABEL || !accepts(label) || !isUsable(element)) continue;
      return { label, automatic: isAutomaticSkip(label), press: () => element.click() };
    }
    return null;
  };
  // Trust the site's own marker even when the label is not in English.
  const marked = adapter.skip === undefined ? null : search(adapter.skip, () => true);
  return marked ?? search(GENERIC_SKIP, isSkipLabel);
}

/** Next episode often sits below the player, so the whole page is searched. */
export function findNext(adapter: SiteAdapter): PageAction | null {
  const selector = adapter.next ? `${adapter.next}, ${GENERIC_NEXT}` : GENERIC_NEXT;
  for (const element of document.querySelectorAll<HTMLElement>(selector)) {
    if (element.matches(DISABLED)) continue;
    return { label: 'Next episode', automatic: false, press: () => element.click() };
  }
  return null;
}

export function mediaTitle(): string {
  // An empty title counts as missing, hence no "??".
  const title = navigator.mediaSession.metadata?.title ?? '';
  return title === '' ? cleanTitle(document.title) : title;
}
