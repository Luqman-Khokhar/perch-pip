import { adoptStyles, h } from '../shared/dom.ts';
import css from './overlay.css';

export interface Overlay {
  host: HTMLElement;
  shadow: ShadowRoot;
}

/** A small fixed layer on the page whose styles cannot leak in or out. */
export function createOverlay(name: string): Overlay {
  // A reloaded extension leaves its old layer behind. Replace it.
  document.querySelector(`[data-perch="${name}"]`)?.remove();
  const host = h(document, 'div', { 'data-perch': name });
  const shadow = host.attachShadow({ mode: 'closed' });
  adoptStyles(shadow, globalThis, css);
  return { host, shadow };
}
