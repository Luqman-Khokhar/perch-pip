import type { Session } from './session.ts';

/** The browser's own floating window. Works inside iframes, where the enhanced one is not allowed. */
export async function openClassic(
  video: HTMLVideoElement,
  seekStep: number,
  onClose: () => void,
): Promise<Session> {
  const wasDisabled = video.disablePictureInPicture;
  video.disablePictureInPicture = false;
  try {
    await video.requestPictureInPicture();
  } catch (error) {
    video.disablePictureInPicture = wasDisabled;
    throw error;
  }

  addSeekButtons(video, seekStep);
  video.addEventListener(
    'leavepictureinpicture',
    () => {
      video.disablePictureInPicture = wasDisabled;
      onClose();
    },
    { once: true },
  );

  return {
    close: () => {
      if (document.pictureInPictureElement) void document.exitPictureInPicture();
    },
  };
}

/** Chrome shows skip buttons in its window only when a page handles these actions. */
function addSeekButtons(video: HTMLVideoElement, seekStep: number): void {
  const { mediaSession } = navigator;
  mediaSession.setActionHandler('seekbackward', ({ seekOffset }) => {
    video.currentTime = Math.max(0, video.currentTime - (seekOffset ?? seekStep));
  });
  mediaSession.setActionHandler('seekforward', ({ seekOffset }) => {
    video.currentTime = Math.min(video.duration, video.currentTime + (seekOffset ?? seekStep));
  });
}
