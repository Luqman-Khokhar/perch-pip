/** Document Picture-in-Picture, which the DOM typings do not cover yet. */
export interface DocumentPip extends EventTarget {
  readonly window: Window | null;
  requestWindow(options?: { width?: number; height?: number }): Promise<PipWindow>;
}

export type PipWindow = Window & typeof globalThis;

export function getDocumentPip(): DocumentPip | null {
  // The API only works in the top frame of a secure page.
  if (window.top !== window) return null;
  return (
    (globalThis as { documentPictureInPicture?: DocumentPip }).documentPictureInPicture ?? null
  );
}
