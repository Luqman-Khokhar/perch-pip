import type { Seek } from './seek.ts';
import type { Session } from './session.ts';

/** The browser's own floating window. Works inside iframes, where the enhanced one is not allowed. */
export async function openClassic(
  video: HTMLVideoElement,
  seekStep: number,
  seek: Seek,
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

  addSeekButtons(video, seekStep, seek);
  video.addEventListener(
    'leavepictureinpicture',
    () => {
      video.disablePictureInPicture = wasDisabled;
      removeSeekButtons();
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
function addSeekButtons(video: HTMLVideoElement, seekStep: number, seek: Seek): void {
  const { mediaSession } = navigator;
  mediaSession.setActionHandler('seekbackward', ({ seekOffset }) => {
    seek(video, Math.max(0, video.currentTime - (seekOffset ?? seekStep)));
  });
  mediaSession.setActionHandler('seekforward', ({ seekOffset }) => {
    seek(video, Math.min(video.duration, video.currentTime + (seekOffset ?? seekStep)));
  });
}

function removeSeekButtons(): void {
  navigator.mediaSession.setActionHandler('seekbackward', null);
  navigator.mediaSession.setActionHandler('seekforward', null);
}
