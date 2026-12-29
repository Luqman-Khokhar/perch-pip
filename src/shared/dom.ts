type Attributes = Record<string, string>;

/** Builds elements node by node: no HTML strings, so Trusted Types pages accept it. */
export function h<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  attributes: Attributes = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = doc.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

/** Constructed sheets are not subject to the page's style-src policy. */
export function adoptStyles(target: Document | ShadowRoot, view: typeof globalThis, css: string): void {
  const sheet = new view.CSSStyleSheet();
  sheet.replaceSync(css);
  target.adoptedStyleSheets = [sheet];
}
