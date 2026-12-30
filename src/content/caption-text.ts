/** The parts of a DOM node this module reads. Small enough to fake in tests. */
export interface TextNodeLike {
  readonly nodeName: string;
  readonly nodeValue: string | null;
  readonly childNodes: Iterable<TextNodeLike>;
}

const BLOCKS = new Set(['DIV', 'P', 'LI', 'TR', 'SECTION']);
/** Players pad lines with zero-width spaces, which \s does not match. */
const SPACES = /[\s\u{200b}]+/gu;

function collect(node: TextNodeLike): string {
  if (node.nodeName === '#text') return (node.nodeValue ?? '').replace(SPACES, ' ');
  if (node.nodeName === 'BR') return '\n';
  let text = '';
  for (const child of node.childNodes) text += collect(child);
  return BLOCKS.has(node.nodeName) ? `\n${text}\n` : text;
}

/** Visible lines of a caption element, keeping its line breaks. */
export function captionLines(node: TextNodeLike): string[] {
  return collect(node)
    .split('\n')
    .map((line) => line.replace(SPACES, ' ').trim())
    .filter(Boolean);
}
