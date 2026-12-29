export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where the picture sits inside its element once letterboxed ("object-fit: contain"). */
export function pictureBox(element: Box, aspect: number): Box {
  if (!(aspect > 0) || element.width <= 0 || element.height <= 0) return element;
  const width = Math.min(element.width, element.height * aspect);
  const height = width / aspect;
  return {
    x: element.x + (element.width - width) / 2,
    y: element.y + (element.height - height) / 2,
    width,
    height,
  };
}

/** Moves a box from one picture to another, keeping its relative place and size. */
export function mapBox(box: Box, from: Box, to: Box): Box {
  const scaleX = to.width / from.width;
  const scaleY = to.height / from.height;
  return {
    x: to.x + (box.x - from.x) * scaleX,
    y: to.y + (box.y - from.y) * scaleY,
    width: box.width * scaleX,
    height: box.height * scaleY,
  };
}

/** Share of `target` that `box` covers, 0 to 1. */
export function coverage(box: Box, target: Box): number {
  const width = Math.min(box.x + box.width, target.x + target.width) - Math.max(box.x, target.x);
  const height = Math.min(box.y + box.height, target.y + target.height) - Math.max(box.y, target.y);
  const area = target.width * target.height;
  return width > 0 && height > 0 && area > 0 ? (width * height) / area : 0;
}

const CENTER_TOLERANCE = 8;
const SAME_SIZE_RATIO = 1.5;

/** True when `outer` looks like the player around `video`, with or without black bars. */
export function isPlayerBox(outer: Box, video: Box): boolean {
  if (outer.width < video.width - 2 || outer.height < video.height - 2) return false;
  if (outer.width * outer.height <= video.width * video.height * SAME_SIZE_RATIO) return true;
  const offsetX = Math.abs(outer.x + outer.width / 2 - (video.x + video.width / 2));
  const offsetY = Math.abs(outer.y + outer.height / 2 - (video.y + video.height / 2));
  const touches =
    Math.abs(outer.width - video.width) < CENTER_TOLERANCE ||
    Math.abs(outer.height - video.height) < CENTER_TOLERANCE;
  return touches && offsetX < CENTER_TOLERANCE && offsetY < CENTER_TOLERANCE;
}
