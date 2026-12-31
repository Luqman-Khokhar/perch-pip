import { SEEK_EVENT } from './content/bridge-events.ts';

/**
 * Runs in Netflix's own world. Its player fails with an error when the video element is seeked
 * directly, so seeking has to go through the player's own interface.
 */
interface NetflixPlayer {
  seek(milliseconds: number): void;
}

interface NetflixWindow {
  netflix?: {
    appContext: {
      state: {
        playerApp: {
          getAPI(): {
            videoPlayer: {
              getAllPlayerSessionIds(): string[];
              getVideoPlayerBySessionId(id: string): NetflixPlayer;
            };
          };
        };
      };
    };
  };
}

const INSTALLED = Symbol.for('perch.bridge');
const page = window as unknown as NetflixWindow & Record<symbol, unknown>;

function seek(seconds: number): void {
  const player = page.netflix?.appContext.state.playerApp.getAPI().videoPlayer;
  // Trailers and previews have sessions too. The real one starts with "watch".
  const session = player?.getAllPlayerSessionIds().find((id) => id.startsWith('watch'));
  if (player && session) player.getVideoPlayerBySessionId(session).seek(seconds * 1000);
}

if (!page[INSTALLED]) {
  page[INSTALLED] = true;
  document.addEventListener(SEEK_EVENT, (event) => {
    const seconds = (event as CustomEvent<unknown>).detail;
    if (typeof seconds === 'number' && Number.isFinite(seconds)) seek(seconds);
  });
}
