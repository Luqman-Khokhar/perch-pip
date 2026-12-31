import { send } from '../shared/messages.ts';
import type { SiteAdapter } from './adapters.ts';
import { SEEK_EVENT } from './bridge-events.ts';

export type Seek = (video: HTMLVideoElement, seconds: number) => void;

/** Setting currentTime works nearly everywhere. Netflix needs the page-side helper in bridge.ts. */
export function createSeek(adapter: SiteAdapter): Seek {
  if (!adapter.seekThroughPage) {
    return (video, seconds) => {
      video.currentTime = seconds;
    };
  }
  send({ type: 'install-bridge' });
  return (_video, seconds) => {
    document.dispatchEvent(new CustomEvent(SEEK_EVENT, { detail: seconds }));
  };
}
