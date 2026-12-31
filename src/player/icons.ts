const SVG = 'http://www.w3.org/2000/svg';

/** 24 by 24 paths. "line" icons are stroked, the rest are filled. */
const ICONS = {
  play: { d: 'M8 5.2v13.6a.6.6 0 0 0 .92.5l10.6-6.8a.6.6 0 0 0 0-1l-10.6-6.8a.6.6 0 0 0-.92.5z' },
  pause: { d: 'M7 5h3.4v14H7zM13.6 5H17v14h-3.4z' },
  next: { d: 'M5.5 6v12a.6.6 0 0 0 .94.5l8.7-6a.6.6 0 0 0 0-1l-8.7-6a.6.6 0 0 0-.94.5zM16.4 5.5h2.4v13h-2.4z' },
  back: { d: 'M12 4.6a8 8 0 1 1-8 8M12.4 1.4 9 4.6l3.4 3.2', line: true },
  forward: { d: 'M12 4.6a8 8 0 1 0 8 8M11.6 1.4 15 4.6l-3.4 3.2', line: true },
  volume: { d: 'M4 9.6v4.8h3.4l4.4 3.8V5.8L7.4 9.6zM15 9.2a4 4 0 0 1 0 5.6M17.6 6.6a7.6 7.6 0 0 1 0 10.8', line: true },
  muted: { d: 'M4 9.6v4.8h3.4l4.4 3.8V5.8L7.4 9.6zM15.4 9.6l4.8 4.8M20.2 9.6l-4.8 4.8', line: true },
  captions: { d: 'M5 5.5h14A1.5 1.5 0 0 1 20.5 7v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V7A1.5 1.5 0 0 1 5 5.5zM7 14.6h4.4M14 14.6h3M7 11h2.6M12.2 11H17', line: true },
  replay: { d: 'M4.5 6h9.5M19.5 6v5.5a3 3 0 0 1-3 3H5M8.6 10.9 5 14.5l3.6 3.6', line: true },
  pip: { d: 'M20.5 11V7A1.5 1.5 0 0 0 19 5.5H5A1.5 1.5 0 0 0 3.5 7v10A1.5 1.5 0 0 0 5 18.5h5M13.5 13.5h7v5h-7z', line: true },
  restore: { d: 'M20.5 11V7A1.5 1.5 0 0 0 19 5.5H5A1.5 1.5 0 0 0 3.5 7v10A1.5 1.5 0 0 0 5 18.5h5M20 18.5l-6-5M14 17.8v-4.3h4.3', line: true },
} as const satisfies Record<string, { d: string; line?: boolean }>;

export type IconName = keyof typeof ICONS;

export function createIcon(doc: Document, name: IconName, text?: string): SVGSVGElement {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG, 'path');
  svg.append(path);
  setIcon(svg, name);
  if (text) {
    const label = doc.createElementNS(SVG, 'text');
    label.setAttribute('x', '12');
    label.setAttribute('y', '15.2');
    label.textContent = text;
    svg.append(label);
  }
  return svg;
}

export function setIcon(svg: SVGSVGElement, name: IconName): void {
  const icon: { d: string; line?: boolean } = ICONS[name];
  svg.classList.toggle('line', icon.line === true);
  svg.firstElementChild?.setAttribute('d', icon.d);
}
